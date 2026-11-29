import {test,expect,type Page} from '@playwright/test';
import {preview} from 'vite';
const baseTime=new Date('2026-11-29T04:00:00Z');
async function open(page:Page,url='/#/agenda'){
  await page.emulateMedia({reducedMotion:'reduce'});await page.clock.setFixedTime(baseTime);await page.goto(url);await expect(page.getByRole('navigation',{name:'主导航'})).toBeVisible();
}
async function quick(page:Page,title:string){await page.getByLabel('快速待办名称',{exact:true}).fill(title);await page.getByLabel('快速待办名称',{exact:true}).press('Enter');await expect(page.getByRole('button',{name:title,exact:true})).toBeVisible();}
function row(page:Page,title:string){return page.locator('.agenda-task').filter({has:page.getByRole('button',{name:title,exact:true})});}
async function rows(page:Page,table:string){return page.evaluate(table=>new Promise<unknown[]>((resolve,reject)=>{const r=indexedDB.open('nocturne');r.onsuccess=()=>{const db=r.result,t=db.transaction(table),q=t.objectStore(table).getAll();q.onsuccess=()=>{resolve(q.result);db.close();};q.onerror=()=>reject(q.error);};r.onerror=()=>reject(r.error);}),table);}
test('Dashboard captures, completes, reopens and reloads tasks without habits',async({page},info)=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await open(page,'/');
  await quick(page,'提交实验报告');await page.addStyleTag({content:'.toast-stack{visibility:hidden!important}'});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:info.outputPath('agenda-dashboard.png'),fullPage:true});expect((await rows(page,'journal') as {value:{habits:unknown[]}}[])[0].value.habits).toHaveLength(0);
  await page.getByRole('button',{name:'完成待办 提交实验报告',exact:true}).click();await expect(page.getByRole('button',{name:'撤销完成 提交实验报告',exact:true})).toBeVisible();
  await page.reload();await page.getByRole('button',{name:'撤销完成 提交实验报告',exact:true}).click();await expect(page.getByRole('button',{name:'完成待办 提交实验报告',exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'主导航'}).getByRole('link',{name:'每日待办',exact:true}).click();await expect(page.getByRole('button',{name:'提交实验报告',exact:true})).toBeVisible();expect(errors).toEqual([]);
});
test('task details, independent calendar dates, subtasks, archive and trash restore',async({page})=>{
  await open(page);await page.getByRole('button',{name:'新建待办',exact:true}).click();
  const form=page.getByRole('dialog',{name:'新建待办'});await form.getByLabel('事务名称',{exact:true}).fill('机器学习实验报告');
  await form.getByLabel('计划日期',{exact:true}).fill('2026-12-02');await form.getByLabel('截止日期与时间',{exact:true}).fill('2026-12-04T17:00');
  await form.getByRole('combobox',{name:'优先级',exact:true}).selectOption('high');await form.getByLabel('预计耗时（分钟）',{exact:true}).fill('60');
  await form.getByRole('combobox',{name:'四象限',exact:true}).selectOption('q2');await form.getByLabel('待办标签',{exact:true}).fill('课程, ');await form.getByLabel('待办标签',{exact:true}).pressSequentially('实验');
  for(const title of ['运行代码','撰写报告']){await form.getByLabel('新增子任务',{exact:true}).fill(title);await form.getByLabel('新增子任务',{exact:true}).press('Enter');}
  await form.getByRole('button',{name:'保存待办',exact:true}).click();await expect(form).toBeHidden();
  await page.getByRole('navigation',{name:'待办视图'}).getByRole('button',{name:/未来/}).click();await expect(row(page,'机器学习实验报告')).toContainText('高优先级');await expect(row(page,'机器学习实验报告')).toContainText('#实验');
  await row(page,'机器学习实验报告').getByRole('button',{name:'步骤 0/2'}).click();await row(page,'机器学习实验报告').getByLabel('运行代码',{exact:true}).check();await expect(row(page,'机器学习实验报告')).toContainText('步骤 1/2');
  for(const day of ['2026-12-02','2026-12-04']){await page.goto('/#/calendar?date='+day);await expect(page.getByRole('region',{name:'当日待办'})).toContainText('机器学习实验报告');expect(await page.getByRole('button',{name:'机器学习实验报告',exact:true}).count()).toBe(1);}
  await page.goto('/#/agenda?view=upcoming');await page.getByRole('button',{name:'完成待办 机器学习实验报告',exact:true}).click();await page.goto('/#/agenda?view=completed');await expect(row(page,'机器学习实验报告')).toContainText('步骤 2/2');
  await row(page,'机器学习实验报告').getByLabel('更多操作 机器学习实验报告').click();await row(page,'机器学习实验报告').getByRole('button',{name:'归档',exact:true}).click();
  await page.goto('/#/agenda?view=archive');await row(page,'机器学习实验报告').getByLabel('更多操作 机器学习实验报告').click();await row(page,'机器学习实验报告').getByRole('button',{name:'移入回收站'}).click();
  await page.goto('/#/agenda?view=trash');await row(page,'机器学习实验报告').getByLabel('更多操作 机器学习实验报告').click();await row(page,'机器学习实验报告').getByRole('button',{name:'从回收站恢复'}).click();await expect(page.getByRole('button',{name:'机器学习实验报告',exact:true})).toHaveCount(0);
  await page.goto('/#/agenda?view=archive');await expect(page.getByRole('button',{name:'机器学习实验报告',exact:true})).toBeVisible();
});
test('overnight pending tasks remain discoverable and rolling never changes deadlines',async({page})=>{
  await open(page);await page.getByRole('button',{name:'新建待办',exact:true}).click();const form=page.getByRole('dialog',{name:'新建待办'});
  await form.getByLabel('事务名称',{exact:true}).fill('昨天未交作业');await form.getByLabel('计划日期',{exact:true}).fill('2026-11-28');await form.getByLabel('截止日期与时间',{exact:true}).fill('2026-11-28T23:00');await form.getByRole('button',{name:'保存待办',exact:true}).click();
  await page.goto('/#/agenda?view=pending');await expect(row(page,'昨天未交作业')).toContainText('已逾期');
  await page.goto('/#/agenda?view=today');await expect(page.getByRole('button',{name:'昨天未交作业',exact:true})).toHaveCount(0);
  await page.getByLabel('未完成任务跨天方式').selectOption('today');await expect(page.getByRole('button',{name:'昨天未交作业',exact:true})).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-11-30T04:00:00Z'));await page.reload();await expect(page.getByRole('button',{name:'昨天未交作业',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'昨天未交作业',exact:true}).click();await expect(page.getByLabel('计划日期',{exact:true})).toHaveValue('2026-11-28');await expect(page.getByLabel('截止日期与时间',{exact:true})).toHaveValue('2026-11-28T23:00');
});
test('goal, domain, focus, reviews and chronicle reflect task completion',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.clock.install({time:baseTime});await page.goto('/#/domains');
  await page.getByRole('button',{name:'新建领域'}).click();await page.getByLabel('名称',{exact:true}).fill('智识');await page.getByRole('button',{name:'保存',exact:true}).click();
  await page.goto('/#/goals');await page.getByRole('button',{name:'新建目标'}).click();const goalForm=page.getByRole('dialog',{name:'创建目标'});
  await goalForm.getByLabel('目标名称').fill('完成课程实验');await goalForm.getByRole('combobox',{name:'目标类型',exact:true}).selectOption('tasks');await goalForm.getByLabel('目标待办数量').fill('1');await goalForm.getByLabel('人生领域').selectOption({label:'智识'});await goalForm.getByRole('button',{name:'保存目标'}).click();
  await page.getByText('目标详情',{exact:true}).click();await page.getByRole('button',{name:'拆分一个待办'}).click();const form=page.getByRole('dialog',{name:'新建待办'});
  await form.getByLabel('事务名称',{exact:true}).fill('完成首次课程实验');await form.getByLabel('计划日期',{exact:true}).fill('2026-11-29');await form.getByLabel('完成后记录到成长编年史').check();await form.getByRole('button',{name:'保存待办',exact:true}).click();await expect(form).toBeHidden();
  await page.getByRole('button',{name:'开始专注 完成首次课程实验'}).click();await expect(page.getByRole('button',{name:'暂停',exact:true})).toBeVisible();
  await page.clock.fastForward(25*60000+1000);await expect(page.locator('.session-list li')).toHaveCount(1);await page.reload();await expect(page.locator('.session-list li')).toHaveCount(1);
  await page.goto('/#/agenda');await expect(row(page,'完成首次课程实验')).toContainText('已投入 25 分');await page.getByRole('button',{name:'完成待办 完成首次课程实验'}).click();
  await page.goto('/#/goals');await expect(page.getByRole('progressbar',{name:'完成课程实验 进度'})).toHaveAttribute('aria-valuenow','100');
  await page.goto('/#/chronicle');await page.getByRole('combobox',{name:'事件类型',exact:true}).selectOption('event');await expect(page.getByRole('heading',{name:'完成首次课程实验',exact:true})).toBeVisible();
  await page.goto('/#/reviews');await expect(page.locator('.agenda-report')).toContainText('完成首次课程实验');
  await page.goto('/#/domains');await expect(page.locator('.agenda-domain')).toContainText('已完成 1 项');await expect(page.locator('.agenda-domain')).toContainText('25.0 分钟');
});
test('command center quickly creates, searches and completes tasks',async({page})=>{
  await open(page,'/');await page.keyboard.press('Control+k');const search=page.getByLabel('搜索操作、习惯或目标');await search.fill('添加待办 回复合作邮件');await search.press('Enter');
  await expect(page.getByRole('button',{name:'回复合作邮件',exact:true})).toBeVisible();await page.keyboard.press('Control+k');await search.fill('完成待办 回复合作邮件');await search.press('Enter');await expect(page.getByRole('button',{name:'撤销完成 回复合作邮件',exact:true})).toBeVisible();
  await page.keyboard.press('Alt+n');await expect(page.getByRole('dialog',{name:'新建待办'})).toBeVisible();await page.getByLabel('事务名称',{exact:true}).fill('购买生活用品');await page.getByRole('button',{name:'保存待办',exact:true}).click();
  await page.goto('/#/agenda?view=inbox');await expect(page.getByRole('button',{name:'购买生活用品',exact:true})).toBeVisible();
});
test('manual reorder, quadrant drag, search and mobile layout remain usable',async({page},info)=>{
  await open(page);const a='提交 C 语言实验报告',b='检查 China, Closer 网站 SEO',c='整理雅思词汇资料';await quick(page,a);await quick(page,b);await quick(page,c);
  await page.getByRole('button',{name:'上移 '+c,exact:true}).click();await expect(page.locator('.agenda-task-title')).toHaveText([a,c,b]);
  await row(page,c).dragTo(row(page,a));await expect(page.locator('.agenda-task-title')).toHaveText([c,a,b]);
  await page.getByRole('button',{name:a,exact:true}).click();const form=page.getByRole('dialog',{name:'编辑待办'});await form.getByRole('combobox',{name:'优先级',exact:true}).selectOption('high');await form.getByLabel('截止日期与时间',{exact:true}).fill('2026-11-29T17:00');await form.getByRole('button',{name:'保存待办',exact:true}).click();await expect(form).toBeHidden();
  await page.addStyleTag({content:'.toast-stack{visibility:hidden!important}'});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:info.outputPath('agenda-desktop.png'),fullPage:true});
  await page.getByRole('button',{name:'四象限',exact:true}).click();const source=row(page,a),target=page.locator('.agenda-quadrant.q2');await source.scrollIntoViewIfNeeded();const start=(await source.boundingBox())!;await page.mouse.move(start.x+8,start.y+12);await page.mouse.down();await page.mouse.move(start.x+22,start.y+12,{steps:5});await target.scrollIntoViewIfNeeded();const end=(await target.boundingBox())!;await page.mouse.move(end.x+20,end.y+35,{steps:12});await page.mouse.move(end.x+21,end.y+36);await page.mouse.up();await expect(page.locator('.agenda-quadrant.q2')).toContainText(a);
  await page.screenshot({path:info.outputPath('agenda-matrix.png'),fullPage:true});
  await page.getByRole('button',{name:'清单',exact:true}).click();await page.getByLabel('搜索待办').fill('雅思');await expect(page.locator('.agenda-task-title')).toHaveText([c]);await page.getByLabel('搜索待办').fill('');
  await page.setViewportSize({width:390,height:844});await expect(page.getByRole('navigation',{name:'移动导航'})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:info.outputPath('agenda-mobile.png'),fullPage:true});
});
test('encrypted backups restore tasks alongside existing habits and memory cards',async({page},info)=>{
  await open(page,'/');await page.getByRole('button',{name:'新建习惯',exact:true}).click();await page.getByLabel('习惯名称').fill('英语学习');await page.getByRole('button',{name:'保存习惯'}).click();
  await page.goto('/#/memoria/decks');await page.getByRole('button',{name:'新建卡组',exact:true}).click();await page.getByLabel('卡组名称',{exact:true}).fill('保留卡组');await page.getByRole('button',{name:'保存卡组'}).click();
  await page.goto('/#/memoria/studio');await page.getByLabel('卡片问题',{exact:true}).fill('Q');await page.getByLabel('卡片答案',{exact:true}).fill('A');await page.getByRole('button',{name:'保存卡片笔记'}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();
  await page.goto('/');await quick(page,'备份中的待办');const before=await rows(page,'cards');await page.goto('/#/settings');
  await page.getByRole('button',{name:'导出加密备份',exact:true}).click();await page.getByLabel('备份密码').fill('agenda-password-123');const pending=page.waitForEvent('download');await page.getByRole('button',{name:'加密并下载'}).click();const download=await pending;const path=info.outputPath('agenda-backup.encrypted.json');await download.saveAs(path);
  await page.getByRole('button',{name:'清空数据',exact:true}).click();const clear=page.getByRole('dialog',{name:'清空本地数据'});await clear.getByLabel('输入「清空」确认').fill('清空');await clear.getByRole('button',{name:'确认清空'}).click();await expect(page.getByText('没有进行中的习惯')).toBeVisible();
  await page.getByLabel('选择 JSON 备份').setInputFiles(path);await page.getByLabel('备份密码').fill('agenda-password-123');await page.getByRole('button',{name:'解密并预览'}).click();await expect(page.locator('.import-preview')).toContainText('待办 1 条');await page.getByRole('button',{name:'合并备份',exact:true}).click();await expect(page.getByRole('heading',{name:'导入预览'})).toHaveCount(0);
  await page.goto('/');await expect(page.getByRole('button',{name:'备份中的待办',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'完成打卡 英语学习'})).toBeVisible();expect(await rows(page,'cards')).toEqual(before);
});
test('cached PWA creates and completes tasks after the server is really closed',async({page})=>{
  test.setTimeout(60000);const server=await preview({logLevel:'error',preview:{host:'127.0.0.1',port:4187,strictPort:true}});let stopped=false;
  try{
    await page.goto('http://127.0.0.1:4187/');await expect(page.getByRole('heading',{name:'Make today count.'})).toBeVisible();await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    await server.close();stopped=true;await page.goto('http://127.0.0.1:4187/#/agenda');await page.reload();await quick(page,'离线完成实验');await page.getByRole('button',{name:'完成待办 离线完成实验'}).click();await page.reload();await expect(page.getByRole('button',{name:'撤销完成 离线完成实验'})).toBeVisible();
  }finally{if(!stopped)await server.close();}
});

test('real tabs reject stale edits, synchronize completion and claim one due reminder',async({context,page})=>{
  await context.grantPermissions(['notifications']);await open(page);await quick(page,'跨窗口实验');const other=await context.newPage();await other.clock.setFixedTime(baseTime);await other.emulateMedia({reducedMotion:'reduce'});await other.goto('/#/agenda');await expect(other.getByRole('button',{name:'跨窗口实验',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'跨窗口实验',exact:true}).click();await page.getByLabel('说明（可选）').fill('窗口 A 的未保存修改');
  await other.getByRole('button',{name:'完成待办 跨窗口实验'}).click();await expect(other.getByRole('button',{name:'撤销完成 跨窗口实验'})).toBeVisible();
  await page.getByRole('dialog',{name:'编辑待办'}).getByRole('button',{name:'保存待办'}).click();await expect(page.getByRole('dialog',{name:'编辑待办'}).getByRole('alert')).toContainText('其他窗口');
  await page.getByRole('dialog',{name:'编辑待办'}).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'撤销完成 跨窗口实验'})).toBeVisible();
  await page.getByRole('button',{name:'撤销完成 跨窗口实验'}).click();await expect(other.getByRole('button',{name:'完成待办 跨窗口实验'})).toBeVisible();
  await page.bringToFront();await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole('button',{name:'新建待办',exact:true}).click();const form=page.getByRole('dialog',{name:'新建待办'});
  await form.getByLabel('事务名称',{exact:true}).fill('提醒提交资料');await form.getByRole('combobox',{name:'待办提醒',exact:true}).selectOption('custom');await form.getByLabel('自定义提醒时间').fill('2026-11-29T11:59');await form.getByRole('button',{name:'保存待办',exact:true}).click();await expect(form).toBeHidden();
  await expect.poll(()=>page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return(await r?.getNotifications()??[]).filter(n=>n.body.includes('提醒提交资料')).length;})).toBe(1);
  const tasks=await rows(page,'tasks') as {title:string;reminderAt:string;reminderClaimedAt:string}[];const t=tasks.find(t=>t.title==='提醒提交资料')!;expect(t.reminderClaimedAt).toBe(t.reminderAt);
  await other.close();await page.reload();await expect(page.getByRole('button',{name:'提醒提交资料',exact:true})).toBeVisible();await expect(page.getByRole('status').filter({hasText:'提醒提交资料到提醒时间了。'})).toHaveCount(0);
});
