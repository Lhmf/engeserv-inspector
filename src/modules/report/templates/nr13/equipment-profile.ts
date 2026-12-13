import fs from 'node:fs';
import path from 'node:path';

export type Nr13EquipmentProfile = {
  key: 'pulverizador' | 'vaso' | 'bomba' | 'caldeira' | 'tanque' | 'tubulacao' | 'equipamento';
  label: string;
  articleLabel: string;
  title: string;
  shortTitle: string;
  diagramFile: string;
  diagramAlt: string;
  measurementLabel: string;
  standardReference: string;
};

const PROFILES: Record<Nr13EquipmentProfile['key'], Nr13EquipmentProfile> = {
  pulverizador: {
    key: 'pulverizador',
    label: 'Pulverizador pressurizado',
    articleLabel: 'do pulverizador pressurizado',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM PULVERIZADOR PRESSURIZADO',
    shortTitle: 'PULVERIZADOR PRESSURIZADO',
    diagramFile: 'equipment-diagram.png',
    diagramAlt: 'Diagrama do pulverizador pressurizado',
    measurementLabel: 'MAPA DE MEDIÇÃO DO CASCO E DOS TAMPOS',
    standardReference: 'NR-13',
  },
  vaso: {
    key: 'vaso',
    label: 'Vaso de pressão',
    articleLabel: 'do vaso de pressão',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM VASO DE PRESSÃO',
    shortTitle: 'VASO DE PRESSÃO',
    diagramFile: 'equipment-diagram.png',
    diagramAlt: 'Diagrama do vaso de pressão',
    measurementLabel: 'MAPA DE MEDIÇÃO DE ESPESSURA POR ULTRASSOM',
    standardReference: 'NR-13',
  },
  bomba: {
    key: 'bomba',
    label: 'Bomba pressurizada',
    articleLabel: 'da bomba pressurizada',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM BOMBA PRESSURIZADA',
    shortTitle: 'BOMBA PRESSURIZADA',
    diagramFile: 'bomba-diagram.png',
    diagramAlt: 'Diagrama da bomba pressurizada',
    measurementLabel: 'MAPA DE MEDIÇÃO DO CORPO E DOS TAMPOS',
    standardReference: 'NR-13',
  },
  caldeira: {
    key: 'caldeira',
    label: 'Caldeira',
    articleLabel: 'da caldeira',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM CALDEIRA',
    shortTitle: 'CALDEIRA',
    diagramFile: 'caldeira-diagram.png',
    diagramAlt: 'Diagrama da caldeira',
    measurementLabel: 'MAPA DE MEDIÇÃO DE ESPESSURA POR ULTRASSOM',
    standardReference: 'NR-13',
  },
  tanque: {
    key: 'tanque',
    label: 'Tanque',
    articleLabel: 'do tanque',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM TANQUE',
    shortTitle: 'TANQUE',
    diagramFile: 'tanque-diagram.png',
    diagramAlt: 'Diagrama do tanque',
    measurementLabel: 'MAPA DE MEDIÇÃO DE ESPESSURA POR ULTRASSOM',
    standardReference: 'NR-13',
  },
  tubulacao: {
    key: 'tubulacao',
    label: 'Tubulação',
    articleLabel: 'da tubulação',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM TUBULAÇÃO',
    shortTitle: 'TUBULAÇÃO',
    diagramFile: 'tubulacao-diagram.png',
    diagramAlt: 'Diagrama da tubulação',
    measurementLabel: 'MAPA DE MEDIÇÃO DE ESPESSURA POR ULTRASSOM',
    standardReference: 'NR-13',
  },
  equipamento: {
    key: 'equipamento',
    label: 'Equipamento sujeito à inspeção',
    articleLabel: 'do equipamento',
    title: 'LAUDO TÉCNICO DE INSPEÇÃO PERIÓDICA\nEM EQUIPAMENTO',
    shortTitle: 'EQUIPAMENTO',
    diagramFile: 'equipment-diagram.png',
    diagramAlt: 'Diagrama do equipamento',
    measurementLabel: 'MAPA DE MEDIÇÃO DE ESPESSURA POR ULTRASSOM',
    standardReference: 'NR-13',
  },
};

function normalise(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function getNr13EquipmentProfile(equipment: Record<string, unknown>): Nr13EquipmentProfile {
  const type = normalise(equipment.type);
  const description = normalise(equipment.description);
  if (description.includes('pulverizador') || type.includes('pulverizador')) return PROFILES.pulverizador;
  if (description.includes('bomba') || type.includes('bomba')) return PROFILES.bomba;
  if (type.includes('caldeira')) return PROFILES.caldeira;
  if (type.includes('tanque')) return PROFILES.tanque;
  if (type.includes('tubul')) return PROFILES.tubulacao;
  if (type.includes('vaso') || type.includes('trocador') || type.includes('reator') || type.includes('compressor')) return PROFILES.vaso;
  return PROFILES.equipamento;
}

export function equipmentDiagramAsset(profile: Nr13EquipmentProfile) {
  const root = path.join(process.cwd(), 'public', 'report-template');
  const candidate = path.join(root, profile.diagramFile);
  return fs.existsSync(candidate) ? profile.diagramFile : 'equipment-diagram.png';
}
