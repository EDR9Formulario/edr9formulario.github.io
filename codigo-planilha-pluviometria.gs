/**
 * Banco de dados da Pluviometria MCA / EDR-9
 * Cole este código inteiro no Apps Script da planilha (Extensões > Apps Script).
 * Não precisa alterar nada.
 */

const ABA = 'Leituras';
const ABA_LOG = 'Histórico';
const ABA_ARQ = 'Arquivo';
const SENHA = 'MCApluv'; // senha do botão "Zerar histórico"
const PONTOS = [
  'Pilha de rejeito', 'Canteiro Civil Master', 'Dreno 01 / Frente 1 e 2', 'Canteiro EDR9',
  'Dep. geomembrana', 'Dreno 1 / Frente 3', 'E.M.O-02', 'Pilha material orgânico',
  'Dreno 1 / Frente 4', 'A.S-06', 'Ombreira Esquerda', 'Ombreira Direita',
  'Canteiro Colem', 'Bota Fora 2'
];
const CAB = ['Data', 'Horário', 'Período']
  .concat(PONTOS.map((p, i) => (i + 1) + '. ' + p + ' (mm)'))
  .concat(['Observações', 'Último a salvar', 'Atualizado em']);

/** Rode esta função uma vez pelo editor para criar as abas e testar a permissão. */
function configurar() {
  aba_(ABA, CAB);
  aba_(ABA_LOG, ['Salvo em', 'Responsável', 'Data', 'Horário', 'Dados']);
}

function aba_(nome, cab) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getLastRow() === 0) {
    sh.appendRow(cab);
    sh.getRange(1, 1, 1, cab.length).setFontWeight('bold').setBackground('#004d4e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function linha_(sh, data, hora) {
  const n = sh.getLastRow();
  if (n < 2) return -1;
  const v = sh.getRange(2, 1, n - 1, 2).getDisplayValues();
  for (let i = 0; i < v.length; i++) if (v[i][0] === data && v[i][1] === hora) return i + 2;
  return -1;
}

function registro_(r) {
  return {
    data: r[0], hora: r[1], periodo: r[2],
    vals: r.slice(3, 3 + PONTOS.length).map(String),
    obs: r[3 + PONTOS.length], resp: r[4 + PONTOS.length], atualizado: r[5 + PONTOS.length]
  };
}

/** Leitura: ?acao=buscar&data=2026-11-30&hora=07h   ou   ?acao=listar */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const sh = aba_(ABA, CAB);
  if (p.acao === 'listar') {
    const n = sh.getLastRow();
    const dados = n < 2 ? [] : sh.getRange(2, 1, n - 1, CAB.length).getDisplayValues().map(registro_);
    return json_({ ok: true, dados: dados });
  }
  if (!p.data || !p.hora) return json_({ ok: false, erro: 'Informe data e hora.' });
  const l = linha_(sh, p.data, p.hora);
  if (l < 0) return json_({ ok: true, existe: false });
  return json_({ ok: true, existe: true, registro: registro_(sh.getRange(l, 1, 1, CAB.length).getDisplayValues()[0]) });
}

/** Gravação: a página envia data, hora, periodo, vals[14], obs e resp. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.acao === 'zerar') return zerar_(d.senha);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data || '') || !/^(07h|19h)$/.test(d.hora || '')) {
      return json_({ ok: false, erro: 'Data ou horário inválido.' });
    }
    const vals = PONTOS.map((_, i) => String((d.vals || [])[i] || '').slice(0, 10));
    const agora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
    const resp = String(d.resp || '').slice(0, 80);
    const row = [d.data, d.hora, String(d.periodo || '').slice(0, 60)]
      .concat(vals).concat([String(d.obs || '').slice(0, 1000), resp, agora]);
    const sh = aba_(ABA, CAB);
    sh.getRange('A:B').setNumberFormat('@');
    const l = linha_(sh, d.data, d.hora);
    if (l < 0) sh.appendRow(row); else sh.getRange(l, 1, 1, row.length).setValues([row]);
    aba_(ABA_LOG, ['Salvo em', 'Responsável', 'Data', 'Horário', 'Dados'])
      .appendRow([agora, resp, d.data, d.hora, JSON.stringify({ vals: vals, obs: d.obs || '' })]);
    return json_({ ok: true, atualizado: agora });
  } catch (err) {
    return json_({ ok: false, erro: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Zerar histórico: move todas as leituras para a aba Arquivo (nada é apagado de vez). */
function zerar_(senha) {
  if (String(senha || '') !== SENHA) {
    Utilities.sleep(1500);
    return json_({ ok: false, erro: 'Senha incorreta.' });
  }
  const agora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
  const sh = aba_(ABA, CAB);
  const n = sh.getLastRow();
  if (n < 2) return json_({ ok: true, arquivadas: 0 });
  const dados = sh.getRange(2, 1, n - 1, CAB.length).getDisplayValues();
  const arq = aba_(ABA_ARQ, CAB.concat(['Arquivado em']));
  arq.getRange('A:B').setNumberFormat('@');
  arq.getRange(arq.getLastRow() + 1, 1, dados.length, CAB.length + 1)
    .setValues(dados.map(r => r.concat([agora])));
  sh.getRange(2, 1, n - 1, sh.getLastColumn()).clearContent();
  aba_(ABA_LOG, ['Salvo em', 'Responsável', 'Data', 'Horário', 'Dados'])
    .appendRow([agora, 'ZERAR HISTÓRICO', '', '', dados.length + ' leitura(s) movidas para a aba Arquivo']);
  return json_({ ok: true, arquivadas: dados.length });
}
