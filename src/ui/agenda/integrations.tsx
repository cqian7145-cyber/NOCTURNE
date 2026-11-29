import {Link} from 'react-router';
import {Plus} from 'lucide-react';
import {useAgenda} from './task-editor';
import {useJournal} from '../../app/journal';
import {isOpen,isActive,inView,onCalendarDay} from '../../core/agenda/task-engine';
import {taskSummary,taskMinutes} from '../../core/agenda/task-stats';
import {QuickCapture} from './quick-capture';
import {TaskList} from './task-list';
import {PanelHeading} from '../primitives';
import {lastDays} from '../../core/stats';
const pct=(n:number|null)=>n===null?'—':Math.round(n*100)+'%';
export function AgendaDashboard(){
  const {tasks,settings}=useAgenda(),{today,data}=useJournal();
  const visible=settings?tasks.filter(t=>inView(t,'today',new Date(),data.settings.zone,settings)):[];
  const carried=tasks.filter(t=>isActive(t)&&isOpen(t)&&t.scheduledDate&&t.scheduledDate<today).length;
  return <section className="panel agenda-dashboard" aria-label="今日待办"><PanelHeading title="每日待办" detail="一次性的事务，在这里快速记录与执行。" action={<Link className="text-button" to="/agenda">全部待办</Link>}/>
    <QuickCapture scheduledDate={today}/><TaskList tasks={visible} empty="还没有今日待办，输入名称按 Enter 即可添加。"/>
    {carried>0&&<p className="agenda-carry"><Link to="/agenda?view=pending">{carried} 项过往计划仍待处理</Link>，日期已保留，可重新安排。</p>}
  </section>;
}
export function CalendarTasks({date}:{date:string}){
  const {tasks,edit}=useAgenda(),{data}=useJournal(),items=tasks.filter(t=>onCalendarDay(t,date,data.settings.zone));
  return <section className="agenda-calendar" aria-label="当日待办"><PanelHeading title="当日事务" detail="计划与截止日期分别标记，同一任务只显示一次。" action={<button className="text-button" type="button" onClick={()=>edit({draft:{scheduledDate:date}})}><Plus size={14}/>安排事务</button>}/><TaskList tasks={items} calendarDate={date} empty="这一天没有计划或截止事务。"/></section>;
}
export function GoalTasks({goalId}:{goalId:string}){
  const {tasks,edit}=useAgenda(),{data}=useJournal(),goal=data.goals.find(g=>g.id===goalId),items=tasks.filter(t=>!t.deletedAt&&t.goalId===goalId);
  return <section className="agenda-linked"><h3>目标下的具体事务</h3><TaskList tasks={items} empty="为目标安排一个可以着手的小步骤。"/><button className="text-button" type="button" onClick={()=>edit({draft:{goalId,domainId:goal?.domainId}})}>拆分一个待办</button></section>;
}
export function DomainTasks({domainId}:{domainId:string}){
  const {tasks}=useAgenda(),{data}=useJournal(),items=tasks.filter(t=>!t.deletedAt&&t.domainId===domainId);
  return <div className="agenda-domain"><span>待处理 {items.filter(t=>isActive(t)&&isOpen(t)).length} 项</span><span>已完成 {items.filter(t=>t.status==='completed').length} 项</span><span>待办专注 {items.reduce((n,t)=>n+taskMinutes(t.id,data.sessions),0).toFixed(1)} 分钟</span><Link to={'/agenda?view=pending&domain='+domainId}>查看事务</Link></div>;
}
export function TaskReport({start,end,full=false}:{start?:string;end?:string;full?:boolean}){
  const {tasks}=useAgenda(),{data,today}=useJournal(),summary=taskSummary(tasks,data.sessions,data.settings.zone,start??lastDays(today,30),end??today);
  return <section className="panel agenda-report"><PanelHeading title="事务执行" detail={(start??lastDays(today,30))+' 至 '+(end??today)}/>
    <dl className="agenda-report-metrics"><div><dt>周期内完成</dt><dd>{summary.completed.length}<small> 项</small></dd></div><div><dt>计划完成率</dt><dd>{pct(summary.completionRate)}</dd></div><div><dt>到期违约率</dt><dd>{pct(summary.overdueRate)}</dd></div><div><dt>延期事务</dt><dd>{summary.postponed.length}<small> 项</small></dd></div></dl>
    <p>本期计划 {summary.counted} 项，已达成 {summary.complete} 项，尚未完成 {summary.open.length} 项。已取消 {summary.cancelled} 项单列，不进入完成率；重新安排 {summary.rescheduled.length} 项，其中延期 {summary.postponed.length} 项。</p>
    <p>预计 {summary.estimated} 分钟，关联专注实际累计 {Number(summary.actual.toFixed(1))} 分钟。专注按会话标识去重，不与其他模块的同一时长再次相加。</p>
    {full&&<><div className="agenda-report-lists"><div><h3>本期完成</h3>{summary.completed.slice(0,8).map(t=><p key={t.id}>{t.title}</p>)}</div><div><h3>延期 / 待处理</h3>{summary.postponed.slice(0,4).map(t=><p key={t.id}>{t.title} · 计划已后移</p>)}{summary.open.slice(0,6).map(t=><p key={t.id}>{t.title} · 未完成</p>)}</div></div><p className="field-note">完成率按本期计划日期（无计划时按创建日期）形成的事务集合计算。到期违约率只看该集合中截至期末已到期的任务，比较完成时刻与截止时刻；延期仅计算手动将计划日期后移的事务，跨天展示不计延期。数据依据当前记录回算。</p></>}
    <Link className="text-button" to="/agenda?view=pending">查看待处理事务</Link>
  </section>;
}
export function MemoriaTaskAction(){
  const {edit}=useAgenda();
  return <button type="button" className="button secondary" onClick={()=>edit({draft:{title:'整理知识与专项复习',tags:['学习']}})}>安排一次性学习任务</button>;
}
