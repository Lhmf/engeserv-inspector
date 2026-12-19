import EquipmentForm from "../EquipmentForm";

export default function NovoEquipamentoPage({ searchParams }: { searchParams: { cliente?: string; doc?: string } }) {
  return <EquipmentForm mode="create" initialClientId={searchParams.cliente} initialDocId={searchParams.doc} />;
}
