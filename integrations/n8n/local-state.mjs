// Diagnostico somente leitura. Nunca exporta dados de credenciais ou executa workflows.
// O caminho do banco/config pode ser sobrescrito por N8N_STATE_DB_PATH/N8N_STATE_CONFIG_PATH
// (usado pelos testes com um banco real descartavel); o padrao e o volume do container.
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const dbPath=process.env.N8N_STATE_DB_PATH || '/home/node/.n8n/database.sqlite';
const configPath=process.env.N8N_STATE_CONFIG_PATH || '/home/node/.n8n/config';
let state={ownerReady:false,activeWorkflows:0,apiCredential:false,smtpCredential:false,slaExists:false,slaReady:false,inatividadeExists:false,inatividadeReady:false,distribuicaoExists:false,distribuicaoReady:false,encryptionKeyHash:null,apiCredentialId:null};
if(fs.existsSync(configPath)) {
  const key=JSON.parse(fs.readFileSync(configPath,'utf8')).encryptionKey;
  if(key)state.encryptionKeyHash=createHash('sha256').update(key).digest('hex');
}
if(fs.existsSync(dbPath)) {
  const db=new DatabaseSync(dbPath,{readOnly:true});
  try {
    const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t=>t.name);
    if(tables.includes('workflow_entity') && tables.includes('user') && tables.includes('credentials_entity')) {
      state.ownerReady=Boolean(db.prepare("SELECT 1 FROM user WHERE roleSlug='global:owner' AND length(coalesce(email,''))>0").get());
      const flows=db.prepare('SELECT id,active,activeVersionId,nodes FROM workflow_entity').all();
      state.activeWorkflows=flows.filter(w=>w.active || w.activeVersionId).length;
      const credentials=db.prepare('SELECT id,name,type FROM credentials_entity').all();
      const api=credentials.filter(c=>c.name==='SupportAtos local - automacao n8n' && c.type==='httpHeaderAuth');
      const smtp=credentials.filter(c=>c.name==='SupportAtos local - Mailpit SMTP' && c.type==='smtp');
      state.apiCredential=api.length===1;state.smtpCredential=smtp.length===1;
      state.apiCredentialId=api.length===1?api[0].id:null;
      // Prontidao = existencia + integridade estrutural + referencias de credenciais corretas.
      // NAO depende do estado de publicacao (active/activeVersionId): um workflow valido e
      // publicado continua preparado. A protecao contra execucao nao autorizada usa activeWorkflows.
      const parseNodes=flow=>{try{return JSON.parse(flow.nodes)}catch{return null}};
      const sla=flows.find(w=>w.id==='supportatosSlaEmailLocal');
      state.slaExists=Boolean(sla);
      if(sla && state.apiCredential && state.smtpCredential) {
        const nodes=parseNodes(sla);
        state.slaReady=Boolean(nodes) && ['Avaliar SLA','Reservar Email','Confirmar resultado']
          .every(name=>nodes.find(n=>n.name===name)?.credentials?.httpHeaderAuth?.id===api[0].id) &&
          nodes.find(n=>n.name==='Enviar SMTP')?.credentials?.smtp?.id===smtp[0].id;
      }
      const distribution=flows.find(w=>w.id==='supportatosDistribuicaoLocal');
      state.distribuicaoExists=Boolean(distribution);
      if(distribution && state.apiCredential) {
        const nodes=parseNodes(distribution);
        state.distribuicaoReady=Boolean(nodes) && ['Executar distribuicao','Chamado criado']
          .every(name=>nodes.find(n=>n.name===name)?.credentials?.httpHeaderAuth?.id===api[0].id);
      }
      const inactive=flows.find(w=>w.id==='supportatosInatividadeLocal');
      state.inatividadeExists=Boolean(inactive);
      if(inactive && state.apiCredential) {
        const nodes=parseNodes(inactive);
        state.inatividadeReady=Boolean(nodes) &&
          nodes.find(n=>n.name==='Executar inatividade')?.credentials?.httpHeaderAuth?.id===api[0].id;
      }
    }
  } finally {db.close();}
}
console.log(JSON.stringify(state));