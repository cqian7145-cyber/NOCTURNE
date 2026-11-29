import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {useJournal,showNotification} from '../../app/journal';
import {useQuery,memoria} from '../../app/memoria';
import {agenda} from '../../app/agenda';
import {emptyTaskFields,statuses,priorities,type Task,type TaskFields,type AgendaSettings} from '../../core/agenda/model';
import {localDateTime,zonedInstant,quadrant} from '../../core/agenda/task-engine';
import {Field,Dialog} from '../primitives';
import './agenda.css';
type EditorRequest={task?:Task;draft?:Partial<TaskFields>};
type AgendaContextValue={tasks:Task[];settings:AgendaSettings|undefined;error:string;edit:(request?:EditorRequest)=>void};
const AgendaContext=createContext<AgendaContextValue|undefined>(undefined);
export function useAgenda(){const value=useContext(AgendaContext);if(!value)throw new Error('AgendaProvider required');return value;}
export function AgendaProvider({children}:{children:ReactNode}){
  const {value,error}=useQuery(async()=>({tasks:await agenda.db.tasks.orderBy('sortOrder').toArray(),settings:await agenda.settings()}));
  const [request,setRequest]=useState<EditorRequest>(),{data,time,notify}=useJournal();
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.altKey&&e.key.toLowerCase()==='n'&&!e.repeat&&!document.querySelector('dialog[open]')){e.preventDefault();setRequest({});}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  useEffect(()=>{
    if(!data.settings.reminders)return;let checking=false,active=true;
    const check=()=>{if(checking||document.visibilityState!=='visible')return;checking=true;
      void agenda.claimReminders().then(items=>{if(!active||!items.length)return;const body=items.map(t=>t.title).slice(0,3).join('、')+(items.length>3?'等事务':'')+'到提醒时间了。';
        notify(body,'reminder');void showNotification(body,'agenda-'+items.slice(0,3).map(t=>t.id).join('-'),'NOCTURNE 待办提醒');
      }).catch(()=>{if(active)notify('待办提醒暂时无法读取，稍后会重试。','error');}).finally(()=>{checking=false;});};
    check();document.addEventListener('visibilitychange',check);window.addEventListener('focus',check);
    return()=>{active=false;document.removeEventListener('visibilitychange',check);window.removeEventListener('focus',check);};
  },[data.settings.reminders,time,value?.tasks,notify]);
  return <AgendaContext.Provider value={{tasks:value?.tasks??[],settings:value?.settings,error,edit:r=>setRequest(r??{})}}>
    {children}{request&&<TaskEditor key={request.task?.id??'new'} request={request} close={()=>setRequest(undefined)}/>}
  </AgendaContext.Provider>;
}
function TaskEditor({request,close}:{request:EditorRequest;close:()=>void}){
  const {data,commit,reduced}=useJournal(),{value:decks=[]}=useQuery(()=>memoria.db.decks.toArray());
  const original=request.task,[fields,setFields]=useState<TaskFields>(()=>emptyTaskFields({...request.task,...request.draft}));
  const [tagsText,setTagsText]=useState(fields.tags.join(', '));
  const [due,setDue]=useState(localDateTime(original?.dueAt,data.settings.zone)),[reminder,setReminder]=useState(localDateTime(original?.reminderAt,data.settings.zone)),[reminderMode,setReminderMode]=useState(original?.reminderAt?'custom':'none');
  const [newSubtask,setNewSubtask]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),lock=useRef(false);
  function set<K extends keyof TaskFields>(key:K,value:TaskFields[K]){setFields(f=>({...f,[key]:value}));}
  function addSubtask(){const title=newSubtask.trim();if(!title)return;set('subtasks',[...fields.subtasks,{id:crypto.randomUUID(),title,completed:false}]);setNewSubtask('');}
  async function save(){
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try{
      const dueAt=due?due===localDateTime(original?.dueAt,data.settings.zone)?original?.dueAt:zonedInstant(due,data.settings.zone):undefined;
      let reminderAt:string|undefined;
      if(reminderMode==='custom'&&reminder)reminderAt=zonedInstant(reminder,data.settings.zone);
      if(['0','10','30','60'].includes(reminderMode)){if(!dueAt)throw new Error('先设置截止日期，再选择提前提醒。');reminderAt=new Date(Date.parse(dueAt)-Number(reminderMode)*60000).toISOString();}
      const ok=await commit(()=>agenda.save({...fields,tags:tagsText.split(/[,，]/).map(v=>v.trim()).filter(Boolean),dueAt,reminderAt},original?.id,original?.revision),original?'待办已更新。':'待办已创建。',setError);if(ok)close();
    }catch(e){setError(e instanceof Error?e.message:'请检查表单。');}
    finally{setBusy(false);lock.current=false;}
  }
  const q=quadrant({...fields} as Task);
  return <Dialog title={original?'编辑待办':'新建待办'} reduced={reduced} busy={busy} onClose={close} className="agenda-dialog">
    <form className="dialog-body" onSubmit={e=>{e.preventDefault();void save();}}>
      <Field label="事务名称"><input aria-label="事务名称" autoFocus required maxLength={120} placeholder="例如，提交实验报告" value={fields.title} onChange={e=>set('title',e.target.value)}/></Field>
      <Field label="说明（可选）"><textarea rows={3} value={fields.description} onChange={e=>set('description',e.target.value)}/></Field>
      <div className="form-grid"><Field label="计划日期" hint="打算在哪天处理，可留空放入收件箱。"><input aria-label="计划日期" type="date" value={fields.scheduledDate??''} onChange={e=>set('scheduledDate',e.target.value||undefined)}/></Field>
        <Field label="截止日期与时间" hint={'最迟完成时间，按 '+data.settings.zone+' 保存。'}><input aria-label="截止日期与时间" type="datetime-local" value={due} onChange={e=>setDue(e.target.value)}/></Field>
        <Field label="优先级"><select aria-label="优先级" value={fields.priority} onChange={e=>set('priority',e.target.value as Task['priority'])}>{Object.entries(priorities).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></Field>
        <Field label="预计耗时（分钟）"><input aria-label="预计耗时（分钟）" type="number" min={1} max={10080} value={fields.estimatedMinutes??''} onChange={e=>set('estimatedMinutes',e.target.value?Number(e.target.value):undefined)}/></Field>
        <Field label="状态"><select aria-label="待办状态" value={fields.status} onChange={e=>set('status',e.target.value as Task['status'])}>{Object.entries(statuses).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></Field>
        <Field label="四象限（可选）"><select aria-label="四象限" value={q} onChange={e=>{const v=e.target.value;setFields(f=>({...f,classified:v!=='unassigned',important:['q1','q2'].includes(v),urgent:['q1','q3'].includes(v)}));}}>{[['unassigned','暂不分类'],['q1','重要且紧急'],['q2','重要不紧急'],['q3','紧急不重要'],['q4','不重要不紧急']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="人生领域"><select aria-label="待办人生领域" value={fields.domainId??''} onChange={e=>set('domainId',e.target.value||undefined)}><option value="">不关联</option>{data.domains.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></Field>
        <Field label="关联目标"><select aria-label="待办关联目标" value={fields.goalId??''} onChange={e=>set('goalId',e.target.value||undefined)}><option value="">不关联</option>{data.goals.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></Field>
        <Field label="知识卡组"><select aria-label="待办知识卡组" value={fields.deckId??''} onChange={e=>set('deckId',e.target.value||undefined)}><option value="">不关联</option>{decks.filter(d=>!d.archived).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label="标签（逗号分隔）"><input aria-label="待办标签" value={tagsText} onChange={e=>setTagsText(e.target.value)}/></Field>
        <Field label="提醒"><select aria-label="待办提醒" value={reminderMode} onChange={e=>setReminderMode(e.target.value)}><option value="none">不提醒</option><option value="0">截止时</option><option value="10">提前 10 分钟</option><option value="30">提前 30 分钟</option><option value="60">提前 1 小时</option><option value="custom">自定义时间</option></select></Field>
        {reminderMode==='custom'&&<Field label="自定义提醒时间"><input aria-label="自定义提醒时间" type="datetime-local" required value={reminder} onChange={e=>setReminder(e.target.value)}/></Field>}
      </div>
      <fieldset className="agenda-subtasks"><legend>子任务 · {fields.subtasks.filter(s=>s.completed).length}/{fields.subtasks.length}</legend>
        {fields.subtasks.map(s=><div className="agenda-subtask-edit" key={s.id}><input aria-label={'完成子任务 '+s.title} type="checkbox" checked={s.completed} onChange={e=>setFields(f=>({...f,status:!e.target.checked&&f.status==='completed'?'pending':f.status,subtasks:f.subtasks.map(v=>v.id===s.id?{...v,completed:e.target.checked}:v)}))}/><input aria-label="子任务名称" required maxLength={120} value={s.title} onChange={e=>set('subtasks',fields.subtasks.map(v=>v.id===s.id?{...v,title:e.target.value}:v))}/><button type="button" className="text-button" aria-label={'移除子任务 '+s.title} onClick={()=>set('subtasks',fields.subtasks.filter(v=>v.id!==s.id))}>移除</button></div>)}
        <div className="agenda-subtask-add"><input aria-label="新增子任务" placeholder="写下下一步，按 Enter 添加" maxLength={120} value={newSubtask} onChange={e=>setNewSubtask(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addSubtask();}}}/><button className="button secondary" type="button" onClick={addSubtask} disabled={!newSubtask.trim()}>添加步骤</button></div>
      </fieldset>
      <label className="check-field"><input type="checkbox" checked={fields.recordChronicle} onChange={e=>set('recordChronicle',e.target.checked)}/>完成后记录到成长编年史</label>
      <p className="field-note">应用打开时检查提醒，重新打开后补查。完全关闭应用时无法保证提醒。</p>
      {original?.originalDueAt&&<p className="field-note">首次截止时间 {new Date(original.originalDueAt).toLocaleString('zh-CN',{timeZone:data.settings.zone})}。重新安排计划不会修改截止日期。</p>}
      {error&&<p role="alert" className="form-error">{error}</p>}
      <footer className="dialog-actions"><button className="button secondary" type="button" onClick={close} disabled={busy}>取消</button><button className="button primary" type="submit" disabled={busy}>{busy?'保存中…':'保存待办'}</button></footer>
    </form>
  </Dialog>;
}
