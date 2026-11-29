import {clock} from '../dates';
import type {Snapshot} from '../model';
import type {Task} from './model';
import {isOpen,isOverdue} from './task-engine';
export const taskMinutes=(taskId:string,sessions:Snapshot['sessions'])=>{
  const seen=new Set<string>();return sessions.filter(s=>s.taskId===taskId&&s.completed&&['focus','stopwatch'].includes(s.mode)&&!seen.has(s.id)&&(seen.add(s.id),true)).reduce((n,s)=>n+s.actualSeconds/60,0);
};
export function taskSummary(tasks:Task[],sessions:Snapshot['sessions'],zone:string,start:string,end:string,now=new Date()){
  const day=(s:string)=>clock(zone,new Date(s)).date;
  const all=tasks.filter(t=>!t.deletedAt),cohort=all.filter(t=>{const planned=t.scheduledDate??day(t.createdAt);return planned>=start&&planned<=end;});
  const counted=cohort.filter(t=>t.status!=='cancelled'),complete=counted.filter(t=>t.status==='completed'&&!!t.completedAt&&day(t.completedAt)<=end);
  const due=counted.filter(t=>t.dueAt&&Date.parse(t.dueAt)<=now.getTime()&&day(t.dueAt)<=end);
  const late=due.filter(t=>t.status==='completed'?!!t.completedAt&&t.completedAt>t.dueAt!:true);
  const completed=all.filter(t=>t.status==='completed'&&!!t.completedAt&&day(t.completedAt)>=start&&day(t.completedAt)<=end);
  const rescheduled=all.filter(t=>t.reschedules.some(r=>day(r.at)>=start&&day(r.at)<=end));
  const postponed=rescheduled.filter(t=>t.reschedules.some(r=>r.from&&r.to&&r.to>r.from&&day(r.at)>=start&&day(r.at)<=end));
  const open=counted.filter(t=>isOpen(t)),estimated=counted.reduce((n,t)=>n+(t.estimatedMinutes??0),0);
  const actual=counted.reduce((n,t)=>n+taskMinutes(t.id,sessions),0);
  return{cohort,counted:counted.length,complete:complete.length,completionRate:counted.length?complete.length/counted.length:null,
    completed,rescheduled,postponed,open,cancelled:cohort.filter(t=>t.status==='cancelled').length,overdue:all.filter(t=>isOverdue(t,now)),
    dueCount:due.length,lateCount:late.length,overdueRate:due.length?late.length/due.length:null,estimated,actual};
}
export function taskGoalValues(data:Snapshot,tasks:Task[],asOf=clock(data.settings.zone).date){
  const values:Record<string,number>={};
  for(const goal of data.goals.filter(g=>g.goalType==='tasks')){
    values[goal.id]=tasks.filter(t=>!t.deletedAt&&t.goalId===goal.id&&t.status==='completed'&&t.completedAt&&
      clock(data.settings.zone,new Date(t.completedAt)).date<=asOf&&clock(data.settings.zone,new Date(t.completedAt)).date>=goal.startDate&&(!goal.endDate||clock(data.settings.zone,new Date(t.completedAt)).date<=goal.endDate)).length;
  }return values;
}
