import {useState} from 'react';
import type {Task} from '../../core/agenda/model';
import {TaskItem} from './task-item';
import {Empty} from '../primitives';
export function TaskList({tasks,sortable=false,calendarDate,empty='这里还没有待办'}:{tasks:Task[];sortable?:boolean;calendarDate?:string;empty?:string}){
  const [limit,setLimit]=useState(50);
  return tasks.length?<><ul className="agenda-task-list">{tasks.slice(0,limit).map((task,index)=><TaskItem key={task.id} task={task} previous={tasks[index-1]} next={tasks[index+1]} sortable={sortable} calendarDate={calendarDate}/>)}</ul>{tasks.length>limit&&<button type="button" className="text-button" onClick={()=>setLimit(n=>n+50)}>继续显示 {Math.min(50,tasks.length-limit)} 项（共 {tasks.length}）</button>}</>:<Empty title={empty}/>;
}
