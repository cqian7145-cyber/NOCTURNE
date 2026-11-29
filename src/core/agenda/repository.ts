import {liveQuery} from 'dexie';
import type {JournalDatabase} from '../database';
import {emptySnapshot} from '../model';
import {finishTimer} from '../focus';
import {taskSchema,taskFieldsSchema,agendaSettingsSchema,defaultAgendaSettings,type Task,type TaskInput,type AgendaSettings} from './model';
import {isOpen,isActive} from './task-engine';
import {validateTaskLinks,syncTaskEvent} from './integrations';

const now=()=>new Date().toISOString();
function conflict():never{throw new Error('事务已在其他窗口更新，请关闭编辑器后重新打开。');}
export function createTaskRepository(db:JournalDatabase){
  const transaction=<T>(fn:()=>Promise<T>)=>db.transaction('rw',[db.tasks,db.journal,db.decks,db.agendaSettings],fn);
  async function find(id:string,expected:number){const task=await db.tasks.get(id);if(!task||task.revision!==expected)conflict();return task;}
  function lifecycle(task:Task,previous?:Task){
    if(task.status==='completed'){task.completedAt=previous?.status==='completed'?previous.completedAt:now();task.subtasks=task.subtasks.map(s=>({...s,completed:true}));}
    else delete task.completedAt;
    if(task.status==='cancelled')task.cancelledAt=previous?.status==='cancelled'?previous.cancelledAt:now();else delete task.cancelledAt;
  }
  async function put(task:Task,previous?:Task){
    task.updatedAt=now();task.revision=(previous?.revision??-1)+1;
    const parsed=taskSchema.parse(task);await validateTaskLinks(db,parsed);await db.tasks.put(parsed);
    if(parsed.recordChronicle||previous?.recordChronicle)await syncTaskEvent(db,parsed);
    return parsed;
  }
  const mutate=(id:string,expected:number,change:(t:Task)=>void)=>transaction(async()=>{
    const previous=await find(id,expected),task=structuredClone(previous);change(task);lifecycle(task,previous);return put(task,previous);
  });
  return{
    db,
    observe:()=>liveQuery(async()=>({tasks:await db.tasks.orderBy('sortOrder').toArray(),settings:await db.agendaSettings.get('current')??defaultAgendaSettings()})),
    settings:async()=>await db.agendaSettings.get('current')??defaultAgendaSettings(),
    save(input:TaskInput,id?:string,expected?:number){return transaction(async()=>{
      const fields=taskFieldsSchema.parse(input),previous=id?await find(id,expected??-1):undefined;
      if(previous?.deletedAt)throw new Error('请先从回收站恢复此事务。');
      if(!previous&&await db.tasks.count()>=100000)throw new Error('待办已达本地上限，请先整理历史。');
      const task:Task={id:crypto.randomUUID(),revision:0,sortOrder:((await db.tasks.orderBy('sortOrder').last())?.sortOrder??0)+1024,
        createdAt:now(),updatedAt:now(),reschedules:[],...previous,...fields,tags:[...new Set(fields.tags)]};
      if(previous?.scheduledDate!==fields.scheduledDate&&previous)task.reschedules=[...previous.reschedules,{from:previous.scheduledDate,to:fields.scheduledDate,at:now()}].slice(-500);
      task.originalScheduledDate??=fields.scheduledDate;task.originalDueAt??=fields.dueAt;
      task.reminderClaimedAt=previous?.reminderAt===fields.reminderAt?previous?.reminderClaimedAt:undefined;
      lifecycle(task,previous);return put(task,previous);
    });},
    complete(id:string,expected:number,done:boolean){return mutate(id,expected,t=>{if(t.deletedAt)throw new Error('请先恢复事务。');t.status=done?'completed':'pending';if(!done)delete t.archivedAt;});},
    status(id:string,expected:number,status:Task['status']){return mutate(id,expected,t=>{t.status=status;if(status==='pending')delete t.archivedAt;});},
    archive(id:string,expected:number,value:boolean){return mutate(id,expected,t=>{t.archivedAt=value?now():undefined;});},
    trash(id:string,expected:number,value:boolean){return mutate(id,expected,t=>{t.deletedAt=value?now():undefined;});},
    subtask(id:string,expected:number,subtaskId:string,completed:boolean){return mutate(id,expected,t=>{
      const sub=t.subtasks.find(s=>s.id===subtaskId);if(!sub)throw new Error('子任务已不存在。');
      sub.completed=completed;if(!completed&&t.status==='completed')t.status='pending';
    });},
    reschedule(id:string,expected:number,date?:string){return mutate(id,expected,t=>{
      if(t.scheduledDate===date)return;t.reschedules=[...t.reschedules,{from:t.scheduledDate,to:date,at:now()}].slice(-500);
      t.scheduledDate=date;t.originalScheduledDate??=date;
    });},
    classify(id:string,expected:number,quadrant:string){return mutate(id,expected,t=>{
      if(!['unassigned','q1','q2','q3','q4'].includes(quadrant))throw new Error('无效象限。');
      t.classified=quadrant!=='unassigned';t.important=['q1','q2'].includes(quadrant);t.urgent=['q1','q3'].includes(quadrant);
    });},
    reorder(id:string,expected:number,targetId:string,after=false){return transaction(async()=>{
      if(id===targetId)return;const task=await find(id,expected),target=await db.tasks.get(targetId);
      if(!target||!isActive(target)||!isActive(task))throw new Error('排序目标已不可用。');
      let items=(await db.tasks.orderBy('sortOrder').toArray()).filter(t=>t.id!==id&&isActive(t));
      let index=items.findIndex(t=>t.id===targetId)+(after?1:0);
      let left=items[index-1]?.sortOrder??(items[index]?.sortOrder??1024)-2048,right=items[index]?.sortOrder??left+2048;
      if(right-left<.000001){for(const[i,t]of items.entries()){t.sortOrder=(i+1)*1024;t.revision++;t.updatedAt=now();await db.tasks.put(t);}
        items=(await db.tasks.orderBy('sortOrder').toArray()).filter(t=>t.id!==id&&isActive(t));index=items.findIndex(t=>t.id===targetId)+(after?1:0);
        left=items[index-1]?.sortOrder??0;right=items[index]?.sortOrder??left+2048;
      }
      await db.tasks.update(id,{sortOrder:(left+right)/2,revision:task.revision+1,updatedAt:now()});
    });},
    saveSettings(value:AgendaSettings){return transaction(async()=>{await db.agendaSettings.put(agendaSettingsSchema.parse({...value,updatedAt:now()}));});},
    startFocus(id:string,expected:number,minutes=25,mode:'focus'|'stopwatch'='focus'){return transaction(async()=>{
      if(!Number.isInteger(minutes)||minutes<1||minutes>180)throw new Error('请输入 1–180 分钟。');
      const task=await find(id,expected);if(!isActive(task)||!isOpen(task))throw new Error('仅未完成、未归档的事务可开始专注。');
      const row=await db.journal.get('current'),data=row?.value??emptySnapshot(),time=Date.now();finishTimer(data,time);
      if(data.timer){if(data.timer.taskId===id)return data.timer.id;throw new Error('已有其他计时，请先在专注页面结束或重置。');}
      const timerId=crypto.randomUUID();data.timer={id:timerId,taskId:id,task:task.title,goalId:task.goalId,domainId:task.domainId,deckId:task.deckId,
        mode,startedAt:time,plannedSeconds:mode==='stopwatch'?86400:minutes*60,remainingMs:mode==='stopwatch'?0:minutes*60000,
        deadline:mode==='stopwatch'?null:time+minutes*60000,...(mode==='stopwatch'?{elapsedMs:0,runningSince:time}:{})};
      task.status='in_progress';task.revision++;task.updatedAt=now();await db.tasks.put(task);await db.journal.put({id:'current',value:data});return timerId;
    });},
    claimReminders(){return transaction(async()=>{
      const data=(await db.journal.get('current'))?.value;if(!data?.settings.reminders)return[];
      const due=await db.tasks.where('reminderAt').belowOrEqual(now()).filter(t=>isActive(t)&&isOpen(t)&&t.reminderClaimedAt!==t.reminderAt).toArray();
      for(const task of due)await db.tasks.update(task.id,{reminderClaimedAt:task.reminderAt});return due.map(t=>({id:t.id,title:t.title}));
    });},
  };
}
