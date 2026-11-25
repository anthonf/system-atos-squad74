// Diagnostico somente leitura. Nunca exporta dados de credenciais ou executa workflows.
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const path='/home/node/.n8n/database.sqlite';
let state={ownerReady:false,activeWorkflows:0,apiCredential:false,smtpCredential:false,slaExists:false,slaReady:false,inatividadeReady:false,encryptionKeyHash:null};
if(fs.existsSync('/home/node/.n8n/config')) {
  const key=JSON.parse(fs.readFileSync('/home/node/.n8n/config','utf8')).encryptionKey;
  if(key)state.encryptionKeyHash=createHash('sha256').update(key).digest('hex');
}
if(fs.existsSync(path)) {
  const db=new DatabaseSync(path,{readOnly:true});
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
      const sla=flows.find(w=>w.id==='supportatosSlaEmailLocal');
      state.slaExists=Boolean(sla);
      const inactive=flows.find(w=>w.id==='supportatosInatividadeLocal');
      if(sla && state.apiCredential && state.smtpCredential) {
        const nodes=JSON.parse(sla.nodes);
        state.slaReady=!sla.active && !sla.activeVersionId && ['Avaliar SLA','Reservar Email','Confirmar resultado']
          .every(name=>nodes.find(n=>n.name===name)?.credentials?.httpHeaderAuth?.id===api[0].id) &&
          nodes.find(n=>n.name==='Enviar SMTP')?.credentials?.smtp?.id===smtp[0].id;
      }
      if(inactive && state.apiCredential)state.inatividadeReady=!inactive.active && !inactive.activeVersionId &&
        JSON.parse(inactive.nodes).find(n=>n.name==='Executar inatividade')?.credentials?.httpHeaderAuth?.id===api[0].id;
    }
  } finally {db.close();}
}
console.log(JSON.stringify(state));
