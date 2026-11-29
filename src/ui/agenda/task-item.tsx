import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router';
import {motion} from 'motion/react';
import {Check,Ellipsis,Play,ArrowUp,ArrowDown,CalendarDays,GripVertical} from 'lucide-react';
import {agenda} from '../../app/agenda';
import {useJournal} from '../../app/journal';
import {useAgenda} from './task-editor';
import {type Task,priorities,statuses} from '../../core/agenda/model';
import {isOverdue,isOpen} from '../../core/agenda/task-engine';
import {taskMinutes} from '../../core/agenda/task-stats';
import {addDays,clock} from '../../core/dates';
export function TaskItem({task,previous,next,sortable=false,calendarDate}:{task:Task;previous?:Task;next?:Task;sortable?:boolean;calendarDate?:string}){
  const {data,today,reduced,commit,notify}=useJournal(),{edit}=useAgenda(),navigate=useNavigate(),lock=useRef(false),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
  const menu=useRef<HTMLDetailsElement>(null);
  const [subtaskDraft,setSubtaskDraft]=useState<Record<string,boolean>>({});
  useEffect(()=>setSubtaskDraft({}),[task.revision]);
  const overdue=isOverdue(task),done=task.status==='completed';
  async function run(action:()=>Promise<unknown>,success?:string){if(lock.current)return;if(menu.current)menu.current.open=false;lock.current=true;setBusy(true);const ok=await commit(action,success);lock.current=false;setBusy(false);return ok;}
  async function complete(){
    await run(async()=>{const saved=await agenda.complete(task.id,task.revision,!done);notify(done?'待办已重新打开。':'待办已完成。','success',{label:'撤销',run:()=>void commit(()=>agenda.complete(saved.id,saved.revision,done))});});
  }
  const due=task.dueAt?new Date(task.dueAt).toLocaleString('zh-CN',{timeZone:data.settings.zone,month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'';
  const minutes=taskMinutes(task.id,data.sessions),childrenDone=task.subtasks.filter(s=>s.completed).length;
  return <motion.li className="agenda-task" data-status={task.status} data-priority={task.priority} data-overdue={overdue} layout={reduced?false:'position'} initial={false} animate={{opacity:task.deletedAt?.5:1}} transition={{duration:reduced?0:.2}}
    draggable={!busy&&!task.deletedAt} onDragStartCapture={e=>{e.dataTransfer.setData('text/nocturne-task',task.id);}} onDragOver={e=>{if(sortable)e.preventDefault();}}
    onDrop={e=>{if(!sortable)return;e.preventDefault();const id=e.dataTransfer.getData('text/nocturne-task');const moved=agenda.db.tasks.get(id);void moved.then(t=>t&&run(()=>agenda.reorder(t.id,t.revision,task.id)));}}>
    <div className="agenda-task-main">
      {sortable&&<GripVertical className="agenda-grip" size={14} aria-hidden/>}
      <motion.button type="button" className="agenda-check" aria-label={(done?'撤销完成 ':'完成待办 ')+task.title} aria-pressed={done} disabled={busy||!!task.deletedAt||task.status==='cancelled'} onClick={()=>void complete()} whileTap={reduced?undefined:{scale:.88}}>{done&&<Check size={16} aria-hidden/>}</motion.button>
      <div className="agenda-task-copy"><button type="button" className="agenda-task-title" onClick={()=>{if(menu.current)menu.current.open=false;edit({task});}} disabled={!!task.deletedAt}>{task.title}</button>
        <div className="agenda-task-meta">
          {task.priority!=='none'&&<span className="agenda-priority" data-priority={task.priority}>{priorities[task.priority]}优先级</span>}
          {task.status==='in_progress'&&<span>进行中</span>}{task.status==='cancelled'&&<span>已取消</span>}
          {task.scheduledDate&&<span><CalendarDays size={12}/>{task.scheduledDate===today?'今天计划':task.scheduledDate}{calendarDate===task.scheduledDate&&' · 计划'}</span>}
          {due&&<span className={overdue?'agenda-late':''}>{overdue?'已逾期 · ':''}截止 {due}{calendarDate&&clock(data.settings.zone,new Date(task.dueAt!)).date===calendarDate&&' · 截止'}</span>}
          {task.subtasks.length>0&&<button type="button" className="text-button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>步骤 {childrenDone}/{task.subtasks.length}</button>}
          {(minutes>0||task.estimatedMinutes)&&<span>已投入 {Number(minutes.toFixed(1))} 分{task.estimatedMinutes?' / 预计 '+task.estimatedMinutes+' 分':''}</span>}
          {task.domainId&&<span>{data.domains.find(d=>d.id===task.domainId)?.title}</span>}
          {task.tags.map(t=><span className="agenda-tag" key={t}>#{t}</span>)}
          {task.completedAt&&<span>完成于 {clock(data.settings.zone,new Date(task.completedAt)).date}</span>}
        </div>
      </div>
      {!task.deletedAt&&isOpen(task)&&!task.archivedAt&&<button type="button" className="icon-button agenda-focus" aria-label={'开始专注 '+task.title} onClick={()=>void run(async()=>{await agenda.startFocus(task.id,task.revision);navigate('/focus');})} disabled={busy}><Play size={16}/></button>}
      <details ref={menu} className="agenda-task-menu"><summary aria-label={'更多操作 '+task.title}><Ellipsis size={19}/></summary><div className="agenda-menu-content">
        {!task.deletedAt?<><button type="button" onClick={()=>edit({task})}>编辑详情</button>
          {isOpen(task)&&<><button type="button" onClick={()=>void run(()=>agenda.reschedule(task.id,task.revision,today))}>安排到今天</button><button type="button" onClick={()=>void run(()=>agenda.reschedule(task.id,task.revision,addDays(today,1)))}>安排到明天</button><button type="button" onClick={()=>void run(()=>agenda.reschedule(task.id,task.revision))}>移到收件箱</button></>}
          {task.goalId&&<Link to={'/goals?goal='+task.goalId}>关联目标</Link>}{task.deckId&&<Link to={'/memoria/browser?deck='+task.deckId}>关联知识卡组</Link>}
          <button type="button" onClick={()=>void run(()=>agenda.archive(task.id,task.revision,!task.archivedAt))}>{task.archivedAt?'恢复归档':'归档'}</button>
          {task.status==='cancelled'?<button type="button" onClick={()=>void run(()=>agenda.status(task.id,task.revision,'pending'))}>恢复待处理</button>:isOpen(task)&&<button type="button" onClick={()=>void run(()=>agenda.status(task.id,task.revision,'cancelled'))}>取消事务</button>}
          <button type="button" className="danger-quiet" onClick={()=>void run(()=>agenda.trash(task.id,task.revision,true),'已移入回收站，可随时恢复。')}>移入回收站</button></>:<button type="button" onClick={()=>void run(()=>agenda.trash(task.id,task.revision,false),'待办已恢复。')}>从回收站恢复</button>}
      </div></details>
    </div>
    {sortable&&<div className="agenda-order"><button type="button" className="icon-button" aria-label={'上移 '+task.title} disabled={!previous||busy} onClick={()=>previous&&void run(()=>agenda.reorder(task.id,task.revision,previous.id))}><ArrowUp size={13}/></button><button type="button" className="icon-button" aria-label={'下移 '+task.title} disabled={!next||busy} onClick={()=>next&&void run(()=>agenda.reorder(task.id,task.revision,next.id,true))}><ArrowDown size={13}/></button></div>}
    {expanded&&<ul className="agenda-subtask-list">{task.subtasks.map(s=><li key={s.id}><label><input type="checkbox" checked={subtaskDraft[s.id]??s.completed} disabled={busy||!!task.deletedAt} onChange={e=>{if(lock.current)return;const checked=e.target.checked;setSubtaskDraft(v=>({...v,[s.id]:checked}));void run(()=>agenda.subtask(task.id,task.revision,s.id,checked)).then(ok=>{if(!ok)setSubtaskDraft({});});}}/><span>{s.title}</span></label></li>)}</ul>}
    {task.archivedAt&&<small className="agenda-archived-label">已归档 · {statuses[task.status]}</small>}
  </motion.li>;
}
