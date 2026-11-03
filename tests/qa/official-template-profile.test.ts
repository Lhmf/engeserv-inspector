import test from 'node:test';
import assert from 'node:assert/strict';
import { getNr13EquipmentProfile } from '@/modules/report/templates/nr13/equipment-profile';
import { renderOfficialNr13Html } from '@/modules/report/templates/nr13/official-html';

test('seleciona o perfil do laudo pelo tipo e pela descrição do equipamento', () => {
  assert.equal(getNr13EquipmentProfile({ type: 'VASO_DE_PRESSAO' }).key, 'vaso');
  assert.equal(getNr13EquipmentProfile({ type: 'OUTRO', description: 'Bomba pressurizada' }).key, 'bomba');
  assert.equal(getNr13EquipmentProfile({ type: 'OUTRO', description: 'Pulverizador pressurizado' }).key, 'pulverizador');
  assert.equal(getNr13EquipmentProfile({ type: 'CALDEIRA' }).key, 'caldeira');
});

test('o HTML oficial usa identidade comum e conteúdo específico do perfil', () => {
  const html = renderOfficialNr13Html({
    identification: {
      reportNumber: 'LT-TEST-001',
      inspectionDate: '2026-11-01',
      expiresAt: null,
      artNumber: 'ART-TEST',
    },
    client: { name: 'Cliente Teste', cnpj: '00.000.000/0001-00' },
    equipment: {
      type: 'OUTRO',
      description: 'Bomba pressurizada',
      tag: 'B-001',
      serialNumber: 'SER-001',
      fluidClass: 'D',
      riskGroup: 2,
      nr13Category: 'II',
    },
    inspectionData: { measurements: [], inspection: {} },
    attachments: { documents: [], photos: [] },
    engineeringResults: { reliability: 'THEORETICAL' },
    technicalConclusion: { conclusion: 'INDETERMINADO' },
    metadata: {},
  } as any);

  assert.match(html, /BOMBA PRESSURIZADA/);
  assert.match(html, /RESULTADO DA INSPEÇÃO/);
  assert.match(html, /EM AVALIAÇÃO/);
  assert.match(html, /PÁGINA:/);
  assert.doesNotMatch(html, /Pulverizador pressurizado.*alt="Pulverizador pressurizado"/s);
});
