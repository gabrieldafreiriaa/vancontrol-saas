const FUSO_HORARIO = 'America/Sao_Paulo';

// Data de hoje no fuso do Brasil, à meia-noite UTC: mesmo formato das
// datas que chegam dos validators (AAAA-MM-DD), então dá para comparar direto.
// Usar o fuso evita que, entre 21h e meia-noite, "hoje" vire amanhã em UTC.
export function dataDeHoje() {
  const hoje = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO_HORARIO,
  }).format(new Date());

  return new Date(hoje);
}

// Mês de referência no formato AAAA-MM (ex.: 2026-12).
export function mesReferenciaAtual() {
  return dataDeHoje().toISOString().slice(0, 7);
}

// Data de vencimento de uma competência (AAAA-MM). Se o mês não tiver
// o dia configurado (ex.: 31 em abril), usa o último dia do mês.
export function calcularDataVencimento(mesReferencia, diaVencimento) {
  const [ano, mes] = mesReferencia.split('-').map(Number);
  const ultimoDiaDoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();

  return new Date(
    Date.UTC(ano, mes - 1, Math.min(diaVencimento, ultimoDiaDoMes))
  );
}
