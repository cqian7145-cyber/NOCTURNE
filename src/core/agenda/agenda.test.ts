import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {createRepository} from '../repository';
import {JournalDatabase} from '../database';
import {createTaskRepository} from './repository';
import {defaultAgendaSettings,taskSchema} from './model';
import {isOverdue,inView,onCalendarDay,zonedInstant,localDateTime} from './task-engine';
import {taskSummary,taskMinutes,taskGoalValues} from './task-stats';
import {capture,parseFull,restoreFull,exportZip,readBackupFile} from '../memoria/exchange';
import {createMemoryRepository,stamp,blankNote} from '../memoria/repository';
import {encryptBackup,decryptBackup} from '../encryption';
import {makeStats} from '../stats';
let journal:ReturnType<typeof createRepository>,repo:ReturnType<typeof createTaskRepository>,name:string;
beforeEach(async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-11-29T04:00:00Z'));
  name='agenda-'+crypto.randomUUID();journal=createRepository(name);repo=createTaskRepository(journal.database);
  await journal.saveSettings({...((await journal.read()).settings),zone:'Asia/Shanghai'});
});
afterEach(async()=>{journal.close();await Dexie.delete(name);vi.useRealTimers();});
it('captures a title without a habit and writes only the task row',async()=>{
  const before=JSON.stringify(await journal.read()),task=await repo.save({title:'  提交实验报告  '});
  expect(task.title).toBe('提交实验报告');expect(task.scheduledDate).toBeUndefined();expect(await repo.db.tasks.count()).toBe(1);
  expect(JSON.stringify(await journal.read())).toBe(before);expect((await journal.read()).habits).toEqual([]);
});
it('rejects invalid title, date, duplicate subtasks and dangling links atomically',async()=>{
  await expect(repo.save({title:' '})).rejects.toThrow();
  await expect(repo.save({title:'错误日期',scheduledDate:'2026-02-30'})).rejects.toThrow();
  await expect(repo.save({title:'失效关联',goalId:'missing'})).rejects.toThrow(/不存在/);
  await expect(repo.save({title:'重复步骤',subtasks:[{id:'s',title:'a',completed:false},{id:'s',title:'b',completed:false}]})).rejects.toThrow(/重复/);
  expect(await repo.db.tasks.count()).toBe(0);
});
it('completes subtasks together and supports reopening and subtask reopening',async()=>{
  let task=await repo.save({title:'报告',subtasks:[{id:'a',title:'代码',completed:false},{id:'b',title:'提交',completed:false}]});
  task=await repo.complete(task.id,task.revision,true);expect(task.completedAt).toBe('2026-11-29T04:00:00.000Z');expect(task.subtasks.every(s=>s.completed)).toBe(true);
  task=await repo.complete(task.id,task.revision,false);expect(task.completedAt).toBeUndefined();
  task=await repo.complete(task.id,task.revision,true);task=await repo.subtask(task.id,task.revision,'a',false);
  expect(task.status).toBe('pending');expect(task.completedAt).toBeUndefined();expect(task.subtasks[1].completed).toBe(true);
});
it('keeps unscheduled tasks in Inbox, and planned and due dates on different calendar days',async()=>{
  const t=await repo.save({title:'周五交、周三做',scheduledDate:'2026-12-02',dueAt:'2026-12-04T09:00:00.000Z'});
  const now=new Date(),settings=defaultAgendaSettings();
  expect(inView(t,'upcoming',now,'Asia/Shanghai',settings)).toBe(true);
  expect(onCalendarDay(t,'2026-12-02','Asia/Shanghai')).toBe(true);expect(onCalendarDay(t,'2026-12-04','Asia/Shanghai')).toBe(true);
  const inbox=await repo.save({title:'临时想法'});expect(inView(inbox,'inbox',now,'Asia/Shanghai',settings)).toBe(true);
});
it('crossing midnight never rewrites original plan or deadline',async()=>{
  const task=await repo.save({title:'昨天未完成',scheduledDate:'2026-11-28',dueAt:'2026-11-28T15:00:00.000Z'});
  const now=new Date('2026-11-29T04:00:00Z'),settings=defaultAgendaSettings();
  expect(inView(task,'today',now,'Asia/Shanghai',settings)).toBe(false);expect(inView(task,'pending',now,'Asia/Shanghai',settings)).toBe(true);
  expect(inView(task,'today',now,'Asia/Shanghai',{...settings,rollover:'today'})).toBe(true);expect(isOverdue(task,now)).toBe(true);
  const moved=await repo.reschedule(task.id,task.revision,'2026-11-30');expect(moved.dueAt).toBe(task.dueAt);expect(moved.originalScheduledDate).toBe('2026-11-28');
  expect(moved.reschedules).toEqual([{from:'2026-11-28',to:'2026-11-30',at:'2026-11-29T04:00:00.000Z'}]);
});
it('soft delete, restore, archive and cancellation preserve the record',async()=>{
  let t=await repo.save({title:'可恢复'});t=await repo.trash(t.id,t.revision,true);expect(inView(t,'trash',new Date(),'UTC',defaultAgendaSettings())).toBe(true);
  t=await repo.trash(t.id,t.revision,false);t=await repo.archive(t.id,t.revision,true);expect(isOverdue(t)).toBe(false);
  t=await repo.status(t.id,t.revision,'cancelled');expect(t.cancelledAt).toBeTruthy();t=await repo.status(t.id,t.revision,'pending');
  expect(t.archivedAt).toBeUndefined();expect(t.cancelledAt).toBeUndefined();expect(await repo.db.tasks.count()).toBe(1);
});
it('serializes two tabs and rejects stale detail saves without lost updates',async()=>{
  const t=await repo.save({title:'原始'}),otherJournal=createRepository(name),other=createTaskRepository(otherJournal.database);
  try{
    const results=await Promise.allSettled([repo.save({...t,title:'窗口 A'},t.id,t.revision),other.save({...t,title:'窗口 B'},t.id,t.revision)]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect((await other.db.tasks.get(t.id))!.revision).toBe(1);
    await expect(other.complete(t.id,0,true)).rejects.toThrow(/其他窗口/);
  }finally{otherJournal.close();}
});
it('manual reorder changes task rows and preserves unrelated journal data',async()=>{
  const a=await repo.save({title:'A'}),b=await repo.save({title:'B'}),c=await repo.save({title:'C'}),before=JSON.stringify(await journal.read());
  await repo.reorder(c.id,c.revision,a.id);expect((await repo.db.tasks.orderBy('sortOrder').toArray()).map(t=>t.title)).toEqual(['C','A','B']);
  await repo.reorder(a.id,a.revision,b.id,true);expect((await repo.db.tasks.orderBy('sortOrder').toArray()).map(t=>t.title)).toEqual(['C','B','A']);
  expect(JSON.stringify(await journal.read())).toBe(before);
});
it('optional quadrant classification remains explicit',async()=>{
  const t=await repo.save({title:'未分类'});expect(t.classified).toBe(false);
  const q=await repo.classify(t.id,t.revision,'q2');expect(q).toMatchObject({classified:true,important:true,urgent:false});
});
it('claims reminders only once across tabs and re-arms only when changed',async()=>{
  let t=await repo.save({title:'提醒报告',reminderAt:'2026-11-29T03:59:00.000Z'});
  const other=createTaskRepository(repo.db),claims=await Promise.all([repo.claimReminders(),other.claimReminders()]);
  expect(claims.flat()).toHaveLength(1);expect(await repo.claimReminders()).toEqual([]);
  t=(await repo.db.tasks.get(t.id))!;t=await repo.save({...t,title:'改名不重复提醒'},t.id,t.revision);expect(await repo.claimReminders()).toEqual([]);
  t=await repo.save({...t,reminderAt:'2026-11-29T03:58:00.000Z'},t.id,t.revision);expect(await repo.claimReminders()).toHaveLength(1);
  await repo.complete(t.id,t.revision,true);expect(await repo.claimReminders()).toHaveLength(0);
});
it('focus sessions bind to tasks, resume after refresh and count each session once',async()=>{
  const t=await repo.save({title:'读源码'}),timerId=await repo.startFocus(t.id,t.revision,1);
  expect((await journal.read()).timer).toMatchObject({taskId:t.id,task:'读源码'});const current=(await repo.db.tasks.get(t.id))!;
  expect(await repo.startFocus(t.id,current.revision,1)).toBe(timerId);
  vi.setSystemTime(new Date('2026-11-29T04:00:10Z'));await journal.updateTimer('pause',timerId);
  vi.setSystemTime(new Date('2026-11-29T04:10:10Z'));await journal.updateTimer('resume',timerId);
  vi.setSystemTime(new Date('2026-11-29T04:11:10Z'));await journal.updateTimer('tick',timerId);await journal.updateTimer('tick',timerId);
  const sessions=(await journal.read()).sessions;expect(sessions).toHaveLength(1);expect(taskMinutes(t.id,[...sessions,...sessions])).toBe(1);
});
it('does not start a second timer or partially change task status',async()=>{
  const a=await repo.save({title:'A'}),b=await repo.save({title:'B'});await repo.startFocus(a.id,a.revision);
  await expect(repo.startFocus(b.id,b.revision)).rejects.toThrow(/其他计时/);expect((await repo.db.tasks.get(b.id))!.status).toBe('pending');
});
it('completed important tasks create one chronicle event and undo removes it',async()=>{
  let t=await repo.save({title:'完成里程碑',recordChronicle:true});t=await repo.complete(t.id,t.revision,true);
  expect((await journal.read()).events.filter(e=>e.sourceTaskId===t.id)).toHaveLength(1);
  t=await repo.save({...t,description:'补充'},t.id,t.revision);expect((await journal.read()).events).toHaveLength(1);
  await repo.complete(t.id,t.revision,false);expect((await journal.read()).events).toHaveLength(0);
});
it('task goal progress derives from completed associated tasks without habits',async()=>{
  await journal.saveGoal({title:'完成实验',description:'',habitIds:[],goalType:'tasks',targetValue:2,startDate:'2026-11-01'});
  const goal=(await journal.read()).goals[0];let t=await repo.save({title:'第一步',goalId:goal.id});t=await repo.complete(t.id,t.revision,true);
  const data=await journal.read(),values=taskGoalValues(data,await repo.db.tasks.toArray());expect(makeStats(data,'2026-11-29',values).goalProgress(goal).progress).toBe(50);expect(taskGoalValues(data,await repo.db.tasks.toArray(),'2026-11-28')[goal.id]).toBe(0);
  await journal.deleteGoal(goal.id);expect((await repo.db.tasks.get(t.id))!.goalId).toBeUndefined();
});
it('period statistics exclude cancelled tasks and distinguish late completion and reschedules',async()=>{
  const a=await repo.save({title:'逾期后完成',scheduledDate:'2026-11-29',dueAt:'2026-11-29T03:00:00.000Z',estimatedMinutes:30});await repo.complete(a.id,a.revision,true);
  await repo.save({title:'未到截止',scheduledDate:'2026-11-29',dueAt:'2026-12-01T12:00:00.000Z'});
  await repo.save({title:'取消',status:'cancelled',scheduledDate:'2026-11-29'});
  const s=taskSummary(await repo.db.tasks.toArray(),[],'Asia/Shanghai','2026-11-29','2026-11-29');
  expect(s).toMatchObject({counted:2,complete:1,completionRate:.5,lateCount:1,dueCount:1,overdueRate:1,cancelled:1,estimated:30,actual:0});
});
it('converts configured time zones and rejects DST gaps',()=>{
  expect(zonedInstant('2026-11-29T17:00','Asia/Shanghai')).toBe('2026-11-29T09:00:00.000Z');
  expect(localDateTime('2026-11-29T09:00:00.000Z','Asia/Shanghai')).toBe('2026-11-29T17:00');
  expect(()=>zonedInstant('2026-03-08T02:30','America/New_York')).toThrow(/夏令时/);
});
it('complete JSON, encrypted and ZIP backups retain task history and focus links',async()=>{
  let t=await repo.save({title:'备份实验',scheduledDate:'2026-11-29',subtasks:[{id:'s',title:'步骤',completed:false}]});
  await repo.startFocus(t.id,t.revision,1);vi.setSystemTime(new Date('2026-11-29T04:02:00Z'));await journal.updateTimer('tick',(await journal.read()).timer!.id);
  t=(await repo.db.tasks.get(t.id))!;await repo.complete(t.id,t.revision,true);
  const plain=await journal.backup(),encrypted=await encryptBackup(plain,'long-password-123'),parsed=parseFull(await decryptBackup(encrypted,'long-password-123'));
  const zip=await exportZip(repo.db),zipped=await readBackupFile(new File([zip as BlobPart],'tasks.zip'));expect(zipped.tasks).toEqual(parsed.tasks);
  await journal.clear();await restoreFull(repo.db,parsed,'replace');expect(await repo.db.tasks.count()).toBe(1);expect((await journal.read()).sessions[0].taskId).toBe(t.id);
});
it('older V3 backups migrate into V4 without clearing tasks on merge',async()=>{
  await repo.save({title:'保留'});const current=await capture(repo.db);
  const v3={version:3,exportedAt:current.exportedAt,journal:current.journal,memory:current.memory};
  const old=parseFull(JSON.stringify(v3));expect(old.version).toBe(4);expect(old.tasks).toEqual([]);
  await restoreFull(repo.db,old,'merge');expect(await repo.db.tasks.count()).toBe(1);
});
it('backup validation fails before replacement when tasks have invalid references or duplicates',async()=>{
  await repo.save({title:'安全保留'});const data=await capture(repo.db),bad=structuredClone(data);bad.tasks[0].goalId='missing';
  await expect(restoreFull(repo.db,bad,'replace')).rejects.toThrow(/关联缺失/);expect(await repo.db.tasks.count()).toBe(1);
  const duplicate=structuredClone(data);duplicate.tasks.push(duplicate.tasks[0]);expect(()=>parseFull(JSON.stringify(duplicate))).toThrow(/重复/);
  expect(taskSchema.parse(data.tasks[0]).title).toBe('安全保留');
});
it('upgrades an actual V3 database while preserving FSRS cards and logs byte-for-byte',async()=>{
  const m=createMemoryRepository(repo.db),deck={...stamp(),name:'已有学习',archived:false};await m.saveDeck(deck);await m.saveNote({...blankNote(deck.id),front:'Q',back:'A'});
  const s=await m.startSession('daily');await m.reveal(s.id,s.revision);const r=(await m.recall(s.id))!;await m.grade(s.id,r.session.revision,r.card!.id,r.card!.revision,4,crypto.randomUUID());
  const backup=await capture(repo.db),oldName='v3-'+crypto.randomUUID(),old=new Dexie(oldName);
  old.version(3).stores({journal:'id',knowledgeNodes:'id,parentId,domainId,updatedAt',knowledgeBlocks:'id,nodeId,[nodeId+order]',decks:'id,parentId',notes:'id,nodeId,deckId,origin,*tags,updatedAt',cards:'id,noteId,deckId,memory.due,memory.state,[deckId+memory.due],[eligible+memory.due]',reviewLogs:'id,cardId,sessionId,reviewedAt,[cardId+reviewedAt]',studySessions:'id,status,createdAt',knowledgeLinks:'id,sourceId,targetId',attachments:'id,hash',studyRules:'id,habitId,deckId',memorySettings:'id'});
  await old.table('journal').put({id:'current',value:backup.journal});await old.table('decks').bulkPut(backup.memory.decks);await old.table('notes').bulkPut(backup.memory.notes);await old.table('cards').bulkPut(backup.memory.cards);await old.table('reviewLogs').bulkPut(backup.memory.logs);await old.table('studySessions').bulkPut(backup.memory.sessions);old.close();
  const upgraded=new JournalDatabase(oldName);await upgraded.open();expect(upgraded.verno).toBe(4);expect(await upgraded.tasks.count()).toBe(0);expect(await upgraded.cards.toArray()).toEqual(backup.memory.cards);expect(await upgraded.reviewLogs.toArray()).toEqual(backup.memory.logs);expect((await upgraded.journal.get('current'))!.value).toEqual(backup.journal);upgraded.close();await Dexie.delete(oldName);
});

it('backup merge never revives a completed chronicle event for a newer reopened task',async()=>{
  let task=await repo.save({title:'已重新打开',recordChronicle:true});const pending=await capture(repo.db);
  vi.setSystemTime(new Date('2026-11-29T04:01:00Z'));task=await repo.complete(task.id,task.revision,true);const completed=await capture(repo.db);
  await restoreFull(repo.db,pending,'replace');vi.setSystemTime(new Date('2026-11-29T04:02:00Z'));
  task=(await repo.db.tasks.get(task.id))!;await repo.save({...task,description:'保留未完成状态'},task.id,task.revision);
  await restoreFull(repo.db,completed,'merge');expect((await repo.db.tasks.get(task.id))!.status).toBe('pending');expect((await journal.read()).events).toEqual([]);
});

it('counts explicit postponement separately from earlier planning and Inbox scheduling',async()=>{
  let later=await repo.save({title:'向后安排',scheduledDate:'2026-11-29'});later=await repo.reschedule(later.id,later.revision,'2026-11-30');
  const earlier=await repo.save({title:'提前处理',scheduledDate:'2026-12-03'});await repo.reschedule(earlier.id,earlier.revision,'2026-12-02');
  const inbox=await repo.save({title:'刚安排'});await repo.reschedule(inbox.id,inbox.revision,'2026-11-29');
  const summary=taskSummary(await repo.db.tasks.toArray(),[],'Asia/Shanghai','2026-11-29','2026-11-29');expect(summary.rescheduled).toHaveLength(3);expect(summary.postponed).toHaveLength(1);expect(summary.postponed[0].id).toBe(later.id);
});
