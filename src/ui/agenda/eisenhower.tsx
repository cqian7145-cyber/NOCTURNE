import type {Task} from '../../core/agenda/model';
import {quadrant} from '../../core/agenda/task-engine';
import {agenda} from '../../app/agenda';
import {useJournal} from '../../app/journal';
import {TaskList} from './task-list';
const quadrants=[['q1','重要且紧急','现在着手'],['q2','重要不紧急','安排时间'],['q3','紧急不重要','集中处理或委托'],['q4','不重要不紧急','减少投入'],['unassigned','尚未分类','保持轻松记录']] as const;
export function Eisenhower({tasks}:{tasks:Task[]}){
  const {commit}=useJournal();
  return <div className="agenda-matrix">{quadrants.map(([id,title,subtitle])=><section className={'agenda-quadrant '+id} key={id} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const taskId=e.dataTransfer.getData('text/nocturne-task');void commit(async()=>{const task=await agenda.db.tasks.get(taskId);if(task)await agenda.classify(task.id,task.revision,id);});}}>
    <header><h2>{title}</h2><span>{subtitle}</span></header><TaskList tasks={tasks.filter(t=>quadrant(t)===id)} empty="暂无事务"/>
  </section>)}</div>;
}
