import {clock} from '../dates';
import type {JournalDatabase} from '../database';
import type {Task} from './model';
export async function validateTaskLinks(db:JournalDatabase,task:Task){
  const data=(await db.journal.get('current'))?.value;
  if(task.domainId&&!data?.domains.some(d=>d.id===task.domainId)||task.goalId&&!data?.goals.some(g=>g.id===task.goalId))throw new Error('关联领域或目标已不存在。');
  if(task.deckId&&!await db.decks.get(task.deckId))throw new Error('关联卡组已不存在。');
}
export async function syncTaskEvent(db:JournalDatabase,task:Task){
  const row=await db.journal.get('current');if(!row)return;
  const data=row.value,existing=data.events.find(e=>e.sourceTaskId===task.id),should=task.recordChronicle&&task.status==='completed'&&!task.deletedAt;
  if(!should&&!existing)return;
  if(should){const item={id:existing?.id??'agenda-'+task.id,sourceTaskId:task.id,title:task.title.slice(0,90),date:clock(data.settings.zone,new Date(task.completedAt!)).date,domainId:task.domainId,note:task.description.slice(0,500),updatedAt:task.updatedAt};
    if(existing&&JSON.stringify(existing)===JSON.stringify(item))return;
    if(!existing&&data.events.length>=10000)throw new Error('成长事件已达上限，请先整理历史。');
    data.events=data.events.filter(e=>e.sourceTaskId!==task.id);data.events.push(item);
  }else data.events=data.events.filter(e=>e.sourceTaskId!==task.id);
  await db.journal.put({id:'current',value:data});
}

export function reconcileTaskEvents(data:import('../model').Snapshot,tasks:Task[]){
  const map=new Map(tasks.map(t=>[t.id,t])),should=(t:Task|undefined)=>!!t&&t.recordChronicle&&t.status==='completed'&&!t.deletedAt;
  const events=data.events.filter(e=>!e.sourceTaskId||should(map.get(e.sourceTaskId)));
  const linked=new Set(events.flatMap(e=>e.sourceTaskId?[e.sourceTaskId]:[]));
  for(const task of tasks)if(should(task)&&!linked.has(task.id)){
    events.push({id:'agenda-'+task.id,sourceTaskId:task.id,title:task.title.slice(0,90),date:clock(data.settings.zone,new Date(task.completedAt!)).date,domainId:task.domainId,note:task.description.slice(0,500),updatedAt:task.updatedAt});linked.add(task.id);
  }
  if(events.length>10000)throw new Error('合并后的成长事件超过上限，请先整理历史。');
  return{...data,events};
}
