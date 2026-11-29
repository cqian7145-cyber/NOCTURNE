import {z} from 'zod';
import {validDay} from '../dates';

const id=z.string().regex(/^[a-zA-Z0-9-]{1,96}$/);
const instant=z.iso.datetime();
export const taskFieldsSchema=z.object({
  title:z.string().trim().min(1,'请输入事务名称。').max(120),
  description:z.string().max(10000).default(''),
  status:z.enum(['pending','in_progress','completed','cancelled']).default('pending'),
  priority:z.enum(['none','low','medium','high']).default('none'),
  scheduledDate:z.string().refine(validDay,'无效的计划日期。').optional(),
  dueAt:instant.optional(),reminderAt:instant.optional(),
  estimatedMinutes:z.number().int().min(1).max(10080).optional(),
  domainId:id.optional(),goalId:id.optional(),deckId:id.optional(),
  important:z.boolean().default(false),urgent:z.boolean().default(false),classified:z.boolean().default(false),
  recordChronicle:z.boolean().default(false),
  tags:z.array(z.string().trim().min(1).max(40)).max(40).default([]),
  subtasks:z.array(z.object({id,title:z.string().trim().min(1).max(120),completed:z.boolean()})).max(100).default([]),
});
export const taskSchema=taskFieldsSchema.extend({
  id,revision:z.number().int().nonnegative(),sortOrder:z.number().finite(),
  createdAt:instant,updatedAt:instant,completedAt:instant.optional(),cancelledAt:instant.optional(),
  archivedAt:instant.optional(),deletedAt:instant.optional(),reminderClaimedAt:instant.optional(),
  originalScheduledDate:z.string().refine(validDay).optional(),originalDueAt:instant.optional(),
  reschedules:z.array(z.object({from:z.string().refine(validDay).optional(),to:z.string().refine(validDay).optional(),at:instant})).max(500).default([]),
}).superRefine((task,ctx)=>{
  if(new Set(task.subtasks.map(s=>s.id)).size!==task.subtasks.length)ctx.addIssue({code:'custom',message:'子任务标识重复。'});
  if((task.status==='completed')!==!!task.completedAt)ctx.addIssue({code:'custom',message:'完成状态与时间不一致。'});
  if((task.status==='cancelled')!==!!task.cancelledAt)ctx.addIssue({code:'custom',message:'取消状态与时间不一致。'});
  if(task.updatedAt<task.createdAt)ctx.addIssue({code:'custom',message:'更新时间早于创建时间。'});
});
export const agendaSettingsSchema=z.object({
  id:z.literal('current'),rollover:z.enum(['pending','today']),updatedAt:instant,
});
export type Task=z.infer<typeof taskSchema>;
export type TaskFields=z.infer<typeof taskFieldsSchema>;
export type TaskInput=z.input<typeof taskFieldsSchema>;
export type AgendaSettings=z.infer<typeof agendaSettingsSchema>;
export const defaultAgendaSettings=():AgendaSettings=>({id:'current',rollover:'pending',updatedAt:new Date().toISOString()});
export const emptyTaskFields=(overrides:Partial<TaskFields>={}):TaskFields=>({
  title:'',description:'',status:'pending',priority:'none',important:false,urgent:false,classified:false,
  recordChronicle:false,tags:[],subtasks:[],...overrides,
});
export const priorities={high:'高',medium:'中',low:'低',none:'无'} as const;
export const statuses={pending:'待处理',in_progress:'进行中',completed:'已完成',cancelled:'已取消'} as const;
export const taskViews={today:'今日',inbox:'收件箱',upcoming:'未来',overdue:'逾期',completed:'已完成',archive:'历史档案',pending:'待处理',trash:'回收站'} as const;
export type TaskView=keyof typeof taskViews;
