import { openReports } from './reports.mjs';
const [command,id,label,category,campaign,split] = process.argv.slice(2);
const queue = openReports();
try {
  if (command === 'invite') console.log('/join ' + queue.invite());
  else if (command === 'counts') console.log(JSON.stringify(queue.counts(),null,2));
  else if (command === 'list') console.log(JSON.stringify(queue.list(),null,2));
  else if (command === 'review' && /^\d+$/.test(id)) console.log('Rows updated: ' + queue.review(Number(id),label,category,campaign,split));
  else if (command === 'export' && /^v[0-9]+$/.test(id)) {
    console.log(JSON.stringify({version:id,scope:'Private reviewed development export',
      records:queue.list().filter(row => row.split === 'development' && ['scam','benign'].includes(row.label))},null,2));
  } else {
    console.error('Usage: review invite | counts | list | review ID LABEL CATEGORY CAMPAIGN SPLIT | export v1');
    process.exitCode = 1;
  }
} finally { queue.close(); }
