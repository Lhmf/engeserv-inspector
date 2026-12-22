/**
 * O pdf.js (usado pelo pdf-parse) precisa de DOMMatrix/Path2D/ImageData no Node.
 * Ele tenta pegá-los do pacote nativo @napi-rs/canvas, que não vai junto na
 * função da Vercel ("DOMMatrix is not defined"). Para só extrair texto, basta
 * uma versão simples em JavaScript.
 */
type M = [number, number, number, number, number, number];

class SimpleDOMMatrix {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
  constructor(init?: ArrayLike<number> | string) {
    if (init && typeof init !== "string" && init.length >= 6) {
      if (init.length === 16) [this.a, this.b, this.c, this.d, this.e, this.f] = [init[0], init[1], init[4], init[5], init[12], init[13]];
      else [this.a, this.b, this.c, this.d, this.e, this.f] = Array.from(init).slice(0, 6) as M;
    }
  }
  get m11() { return this.a; } set m11(v) { this.a = v; }
  get m12() { return this.b; } set m12(v) { this.b = v; }
  get m21() { return this.c; } set m21(v) { this.c = v; }
  get m22() { return this.d; } set m22(v) { this.d = v; }
  get m41() { return this.e; } set m41(v) { this.e = v; }
  get m42() { return this.f; } set m42(v) { this.f = v; }
  get is2D() { return true; }
  get isIdentity() { return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0; }
  private set6(m: M) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; return this; }
  private arr(): M { return [this.a, this.b, this.c, this.d, this.e, this.f]; }
  private static mul(x: M, y: M): M {
    return [x[0] * y[0] + x[2] * y[1], x[1] * y[0] + x[3] * y[1], x[0] * y[2] + x[2] * y[3], x[1] * y[2] + x[3] * y[3], x[0] * y[4] + x[2] * y[5] + x[4], x[1] * y[4] + x[3] * y[5] + x[5]];
  }
  private static of(o?: { a?: number; b?: number; c?: number; d?: number; e?: number; f?: number }): M {
    return [o?.a ?? 1, o?.b ?? 0, o?.c ?? 0, o?.d ?? 1, o?.e ?? 0, o?.f ?? 0];
  }
  multiplySelf(o?: SimpleDOMMatrix) { return this.set6(SimpleDOMMatrix.mul(this.arr(), SimpleDOMMatrix.of(o))); }
  preMultiplySelf(o?: SimpleDOMMatrix) { return this.set6(SimpleDOMMatrix.mul(SimpleDOMMatrix.of(o), this.arr())); }
  multiply(o?: SimpleDOMMatrix) { return new SimpleDOMMatrix(this.arr()).multiplySelf(o); }
  translateSelf(x = 0, y = 0) { return this.multiplySelf(new SimpleDOMMatrix([1, 0, 0, 1, x, y])); }
  translate(x = 0, y = 0) { return new SimpleDOMMatrix(this.arr()).translateSelf(x, y); }
  scaleSelf(sx = 1, sy = sx) { return this.multiplySelf(new SimpleDOMMatrix([sx, 0, 0, sy, 0, 0])); }
  scale(sx = 1, sy = sx) { return new SimpleDOMMatrix(this.arr()).scaleSelf(sx, sy); }
  invertSelf() {
    const [a, b, c, d, e, f] = this.arr();
    const det = a * d - b * c;
    if (!det) return this.set6([NaN, NaN, NaN, NaN, NaN, NaN]);
    return this.set6([d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]);
  }
  inverse() { return new SimpleDOMMatrix(this.arr()).invertSelf(); }
  transformPoint(p?: { x?: number; y?: number }) {
    const x = p?.x ?? 0, y = p?.y ?? 0;
    return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f, z: 0, w: 1 };
  }
  toFloat32Array() { return new Float32Array(this.arr()); }
  toFloat64Array() { return new Float64Array(this.arr()); }
}

class SimplePath2D {
  addPath() {} moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} rect() {} closePath() {} arc() {} ellipse() {}
}

class SimpleImageData {
  data: Uint8ClampedArray; width: number; height: number;
  constructor(a: number | Uint8ClampedArray, b: number, c?: number) {
    if (typeof a === "number") { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); }
    else { this.data = a; this.width = b; this.height = c ?? a.length / 4 / b; }
  }
}

export function ensurePdfPolyfills() {
  const g = globalThis as Record<string, unknown>;
  if (!g.DOMMatrix) g.DOMMatrix = SimpleDOMMatrix;
  if (!g.Path2D) g.Path2D = SimplePath2D;
  if (!g.ImageData) g.ImageData = SimpleImageData;
}
