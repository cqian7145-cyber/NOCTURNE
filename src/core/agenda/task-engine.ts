import {clock} from '../dates';
import type {Task,AgendaSettings,TaskView} from './model';
export const isOpen=(t:Task)=>t.status==='pending'||t.status==='in_progress';
export const isActive=(t:Task)=>!t.archivedAt&&!t.deletedAt;
export const isOverdue=(t:Task,now=new Date())=>isActive(t)&&isOpen(t)&&!!t.dueAt&&Date.parse(t.dueAt)<now.getTime();
export function todayTask(t:Task,today:string,zone:string,settings:AgendaSettings){
  if(!isActive(t)||t.status==='cancelled')return false;
  return t.scheduledDate===today||t.status==='completed'&&!!t.completedAt&&clock(zone,new Date(t.completedAt)).date===today||
    isOpen(t)&&(settings.rollover==='today'&&!!t.scheduledDate&&t.scheduledDate<today||!t.scheduledDate&&!!t.dueAt&&clock(zone,new Date(t.dueAt)).date===today);
}
export function inView(t:Task,view:TaskView,now:Date,zone:string,settings:AgendaSettings){
  const today=clock(zone,now).date;
  if(view==='trash')return !!t.deletedAt;
  if(t.deletedAt)return false;
  if(view==='archive')return !!t.archivedAt||t.status==='cancelled';
  if(view==='completed')return t.status==='completed';
  if(!isActive(t))return false;
  if(view==='today')return todayTask(t,today,zone,settings);
  if(view==='inbox')return isOpen(t)&&!t.scheduledDate;
  if(view==='upcoming')return isOpen(t)&&!!t.scheduledDate&&t.scheduledDate>today;
  if(view==='overdue')return isOverdue(t,now);
  return isOpen(t);
}
export const onCalendarDay=(t:Task,date:string,zone:string)=>!t.deletedAt&&(!t.archivedAt||t.status==='completed')&&
  (t.scheduledDate===date||!!t.dueAt&&clock(zone,new Date(t.dueAt)).date===date);
export const quadrant=(t:Task)=>!t.classified?'unassigned':t.important?(t.urgent?'q1':'q2'):(t.urgent?'q3':'q4');
export function localDateTime(instant:string|undefined,zone:string){
  if(!instant)return '';const v=clock(zone,new Date(instant));return v.date+'T'+v.time;
}
export function zonedInstant(local:string,zone:string){
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))throw new Error('请选择有效日期与时间。');
  const desired=Date.parse(local+':00Z');let ms=desired;
  for(let i=0;i<4;i++){const actual=localDateTime(new Date(ms).toISOString(),zone);if(actual===local)return new Date(ms).toISOString();ms+=desired-Date.parse(actual+':00Z');}
  throw new Error('所选时区不存在这个时间，请检查夏令时切换。');
}
export function sortTasks(tasks:Task[],sort='manual'){
  const rank={high:0,medium:1,low:2,none:3};
  return [...tasks].sort((a,b)=>(sort==='priority'?rank[a.priority]-rank[b.priority]:sort==='due'?(a.dueAt??'z').localeCompare(b.dueAt??'z'):sort==='scheduled'?(a.scheduledDate??'z').localeCompare(b.scheduledDate??'z'):a.sortOrder-b.sortOrder)||a.id.localeCompare(b.id));
}
