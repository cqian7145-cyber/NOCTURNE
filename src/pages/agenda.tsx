import {useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'react-router';
import {Plus,List,LayoutGrid} from 'lucide-react';
import {useJournal,useNow,useMedia} from '../app/journal';
import {agenda} from '../app/agenda';
import {useAgenda} from '../ui/agenda/task-editor';
import {QuickCapture} from '../ui/agenda/quick-capture';
import {TaskList} from '../ui/agenda/task-list';
import {Eisenhower} from '../ui/agenda/eisenhower';
import {TaskFilterBar,emptyTaskFilters,filterTasks} from '../ui/agenda/task-filters';
import {inView,sortTasks,isOpen} from '../core/agenda/task-engine';
import {taskViews,type TaskView} from '../core/agenda/model';
import {dateLabel} from '../core/dates';
const english={today:'Today.',inbox:'A place to begin.',upcoming:'What comes next.',overdue:'Still within reach.',completed:'Done, with intention.',archive:'A record of action.',pending:'One thing at a time.',trash:'A second chance.'};
export function Agenda(){
  const {tasks,settings,edit,error}=useAgenda(),{today,data,commit}=useJournal(),[params,setParams]=useSearchParams(),now=useNow(false);
  const view=(Object.keys(taskViews).includes(params.get('view')??'')?params.get('view'):'today') as TaskView;
  const mobile=useMedia('(max-width:600px)'),[filtersOpen,setFiltersOpen]=useState(false);
  const [matrix,setMatrix]=useState(false),[filters,setFilters]=useState(emptyTaskFilters),opened=useRef('');
  const taskId=params.get('task');useEffect(()=>{const task=tasks.find(t=>t.id===taskId);if(task&&opened.current!==task.id){opened.current=task.id;edit({task});}},[taskId,tasks,edit]);
  const domain=params.get('domain');
  const visible=settings?tasks.filter(t=>inView(t,view,new Date(now),data.settings.zone,settings)&&(!domain||t.domainId===domain)):[],filtered=sortTasks(filterTasks(visible,filters),filters.sort);
  const completed=visible.filter(t=>t.status==='completed').length,pending=visible.filter(isOpen).length,tags=[...new Set(tasks.filter(t=>!t.deletedAt).flatMap(t=>t.tags))].sort();
  return <div className="agenda-page">
    <header className="agenda-heading"><div><p className="agenda-date">{dateLabel(today,{year:'numeric',month:'long',day:'numeric',weekday:'long'})}</p><h1>{english[view]}</h1><p>行动的艺术。记下、安排，再专心完成。</p></div><button type="button" className="button primary" onClick={()=>edit({draft:{scheduledDate:view==='today'?today:undefined}})}><Plus size={17}/>新建待办</button></header>
    <nav className="agenda-tabs" aria-label="待办视图">{Object.entries(taskViews).map(([id,label])=><button type="button" key={id} className={view===id?'active':''} aria-pressed={view===id} onClick={()=>{setParams({view:id});setFilters(emptyTaskFilters);}}>{label}<span>{settings?tasks.filter(t=>inView(t,id as TaskView,new Date(now),data.settings.zone,settings)).length:0}</span></button>)}</nav>
    {error&&<p role="alert" className="form-error">待办读取失败。{error}</p>}
    <div className="agenda-summary"><span>本视图 <strong>{visible.length}</strong> 项</span><span>尚未完成 <strong>{pending}</strong></span><span>完成率 <strong>{visible.filter(t=>t.status!=='cancelled').length?Math.round(completed/visible.filter(t=>t.status!=='cancelled').length*100)+'%':'—'}</strong></span></div>
    {domain&&<p className="agenda-carry">领域：{data.domains.find(d=>d.id===domain)?.title??'未找到领域'} <button type="button" className="text-button" onClick={()=>setParams({view})}>查看全部领域</button></p>}
    <QuickCapture scheduledDate={view==='today'?today:undefined}/>
    <div className="agenda-toolbar">{mobile&&<button type="button" className="button secondary" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(v=>!v)}>筛选与搜索</button>}{(!mobile||filtersOpen)&&<TaskFilterBar value={filters} onChange={setFilters} tags={tags}/>}<div className="segmented" aria-label="清单显示方式"><button type="button" aria-pressed={!matrix} onClick={()=>setMatrix(false)}><List size={15}/>清单</button><button type="button" aria-pressed={matrix} onClick={()=>setMatrix(true)}><LayoutGrid size={15}/>四象限</button></div></div>
    {matrix?<Eisenhower tasks={filtered}/>:<TaskList tasks={filtered} sortable={filters.sort==='manual'&&!['trash','archive','completed'].includes(view)} empty={view==='today'?'今天还没有安排事务，从上方记下一件事。':view==='overdue'?'当前没有逾期待办。':'没有符合条件的事务。'}/>}
    <footer className="agenda-footer"><label>未完成任务跨天时 <select aria-label="未完成任务跨天方式" value={settings?.rollover??'pending'} onChange={e=>settings&&void commit(()=>agenda.saveSettings({...settings,rollover:e.target.value as 'pending'|'today'}))}><option value="pending">保留在待处理（默认）</option><option value="today">继续显示在今日</option></select></label><p>只改变展示范围，计划日期与截止日期均保留。快捷新建 <kbd>Alt N</kbd></p></footer>
  </div>;
}
