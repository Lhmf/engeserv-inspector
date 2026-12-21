/**
 * Cloudflare R2 Storage Provider (veja src/lib/r2.ts para as variáveis).
 */
import { r2Delete, r2Put, r2PublicUrl, randomSuffix } from "@/lib/r2";
import type { StorageService, UploadResult } from "../types";

export class R2Storage implements StorageService {
  constructor(private basePath = "engeserv") {}

  private key(pathname: string) {
    // Sufixo aleatório antes da extensão, como o Vercel Blob fazia.
    const full = `${this.basePath}/${pathname}`;
    const dot = full.lastIndexOf(".");
    return dot > full.lastIndexOf("/") ? `${full.slice(0, dot)}-${randomSuffix()}${full.slice(dot)}` : `${full}-${randomSuffix()}`;
  }

  async upload(file: File | Blob, pathname: string): Promise<UploadResult> {
    const key = this.key(pathname);
    const url = await r2Put(key, file, file.type);
    return { url, pathname: key, sizeBytes: file.size, contentType: file.type };
  }

  async uploadBuffer(buffer: ArrayBuffer | Uint8Array, pathname: string, contentType: string): Promise<UploadResult> {
    return this.upload(new Blob([buffer as BlobPart], { type: contentType }), pathname);
  }

  async delete(pathname: string): Promise<void> {
    await r2Delete(pathname.startsWith(`${this.basePath}/`) ? pathname : `${this.basePath}/${pathname}`);
  }

  async getSignedUrl(pathname: string): Promise<string> {
    return r2PublicUrl(pathname);
  }

  async healthCheck(): Promise<boolean> {
    return true;
  }
}
