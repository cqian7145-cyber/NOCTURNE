import type {Task} from '../../core/agenda/model';
import {priorities} from '../../core/agenda/model';
export type TaskFilters={query:string;tag:string;priority:string;status:string;sort:string;date:string};
export const emptyTaskFilters:TaskFilters={query:'',tag:'',priority:'',status:'',sort:'manual',date:''};
export function filterTasks(tasks:Task[],filters:TaskFilters){
  const query=filters.query.trim().toLowerCase();return tasks.filter(t=>(!query||(t.title+' '+t.description+' '+t.tags.join(' ')).toLowerCase().includes(query))&&(!filters.tag||t.tags.includes(filters.tag))&&(!filters.priority||t.priority===filters.priority)&&(!filters.status||t.status===filters.status)&&(!filters.date||t.scheduledDate===filters.date));
}
export function TaskFilterBar({value,onChange,tags}:{value:TaskFilters;onChange:(v:TaskFilters)=>void;tags:string[]}){
  const set=(k:keyof TaskFilters,v:string)=>onChange({...value,[k]:v});
  return <div className="agenda-filters"><input aria-label="搜索待办" placeholder="搜索名称、说明与标签" value={value.query} onChange={e=>set('query',e.target.value)}/>
    <select aria-label="筛选优先级" value={value.priority} onChange={e=>set('priority',e.target.value)}><option value="">全部优先级</option>{Object.entries(priorities).map(([v,l])=><option key={v} value={v}>{l}优先级</option>)}</select>
    <select aria-label="筛选标签" value={value.tag} onChange={e=>set('tag',e.target.value)}><option value="">全部标签</option>{tags.map(t=><option key={t} value={t}>{t}</option>)}</select>
    <select aria-label="筛选状态" value={value.status} onChange={e=>set('status',e.target.value)}><option value="">全部状态</option><option value="pending">待处理</option><option value="in_progress">进行中</option><option value="completed">已完成</option><option value="cancelled">已取消</option></select>
    <select aria-label="待办排序" value={value.sort} onChange={e=>set('sort',e.target.value)}><option value="manual">手动排序</option><option value="priority">按优先级</option><option value="due">按截止时间</option><option value="scheduled">按计划日期</option></select>
    <input aria-label="筛选计划日期" type="date" value={value.date} onChange={e=>set('date',e.target.value)}/>
  </div>;
}
