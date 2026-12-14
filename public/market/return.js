import {decrypt,pending} from './session.js';
const msg=document.getElementById('handoff-message');
const fields=document.getElementById('handoff-data');
try{
 await decrypt(JSON.parse(fields.textContent),{renew:true});
 location.replace('/');
}catch{
 try{sessionStorage.removeItem(pending)}catch{}
 msg.textContent='This browser did not keep the connection in the same tab. Open Risk Desk in Safari and start Load private market reads there.';
}
