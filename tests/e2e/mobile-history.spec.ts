import {test,expect,type Page} from '@playwright/test';

test.use({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const rows=(page:Page)=>page.locator('article.story-message');

async function send(page:Page,text:string){
  await page.locator('.story-composer-input').tap();
  await page.keyboard.insertText(text);
  await button(page,'发送').tap();
}
async function edit(page:Page){
  await rows(page).last().locator('.bubble').tap();
  await page.locator('.studio-inspector nav button').first().tap();
  return page.locator('.message-edit-sheet textarea');
}
async function menu(page:Page,index:number,name:string){
  const row=rows(page).nth(index);
  await row.getByRole('button',{name:'消息操作'}).tap();
  await row.getByRole('menuitem',{name}).tap();
}

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>document.cookie='lorana_tutorial_prompt_seen=1; Path=/');
  await page.goto('/story');
  await send(page,'第一句');
  await send(page,'第二句');
});

test('temporary edits survive undo, redo and explicit draft management',async({page})=>{
  const field=await edit(page);
  await field.fill('未提交的新稿');
  await button(page,'关闭编辑').tap();
  await button(page,'撤销').tap();
  await expect(rows(page)).toHaveCount(1);
  await button(page,'管理暂存消息').tap();
  const dialog=page.getByRole('dialog',{name:'暂存消息'});
  await expect(dialog).toContainText('未提交的新稿');
  await expect(dialog).toContainText('原消息已移除');
  await button(page,'关闭暂存消息').tap();
  await button(page,'重做').tap();
  await page.locator('.pending-edit').tap();
  await expect(field).toHaveValue('未提交的新稿');
  await button(page,'放弃').tap();
  await expect(page.locator('.pending-edit')).toHaveCount(0);
  await expect(rows(page).last()).toContainText('第二句');
});

test('empty eraser and boundary moves leave redo intact',async({page})=>{
  await button(page,'撤销').tap();
  await rows(page).first().locator('.bubble').tap();
  await button(page,'多选').tap();
  await expect(page.getByTitle('整体上移')).toBeDisabled();
  await button(page,'完成').tap();
  await button(page,'演出编辑').tap();
  for (const tool of ['单条橡皮','区间橡皮']){
    await button(page,tool).tap();
    await page.locator('article.player-message').first().tap();
    await expect(button(page,'重做')).toBeEnabled();
  }
  await button(page,'重做').tap();
  await expect(page.locator('article.player-message')).toHaveCount(2);
});

test('batch anchor is restored and can step backward through multiple insertions',async({page})=>{
  await menu(page,0,'下插');
  const field=page.locator('.message-edit-sheet textarea');
  await field.fill('锚点');await field.press('Control+Enter');
  await expect(rows(page)).toHaveCount(3);
  await menu(page,1,'多插');
  await page.keyboard.insertText('继续插入');
  await button(page,'撤销').tap();
  await expect(page.locator('.composer-batch')).toContainText('多插暂停');
  await expect(button(page,'发送')).toBeDisabled();
  await button(page,'重做').tap();
  await button(page,'发送').tap();
  await send(page,'临时内容');
  await button(page,'撤销').tap();
  await send(page,'新分支');
  await expect(page.locator('article.story-message .bubble')).toHaveText(['第一句','锚点','继续插入','新分支','第二句']);
});

test('short viewport retains a usable canvas and an optional character dock',async({page})=>{
  await button(page,'专业').tap();
  const input=page.getByPlaceholder('输入台词或角色名');
  await input.tap();await input.fill('#2');await input.press('Enter');
  await page.setViewportSize({width:360,height:330});
  const canvas=page.locator('.story-editor main');
  await expect.poll(()=>canvas.evaluate(el=>el.clientHeight)).toBeGreaterThan(95);
  await expect(page.getByRole('navigation',{name:'角色选择'})).toBeInViewport();
  await button(page,'折叠角色栏').tap();
  await expect(page.getByRole('navigation',{name:'角色选择'})).toBeHidden();
  await button(page,'展开角色栏').tap();
  await expect(page.getByRole('navigation',{name:'角色选择'})).toBeVisible();
});

test('both touch selection tools accept an end point and switching tools clears selection',async({page})=>{
  await send(page,'第三句');
  await rows(page).first().locator('.bubble').tap();
  await button(page,'多选').tap();
  await button(page,'连选').tap();
  await rows(page).last().locator('.bubble').tap();
  await expect(page.locator('.story-message--selected')).toHaveCount(3);
  await button(page,'完成').tap();
  await button(page,'演出编辑').tap();
  await button(page,'多选批量').tap();
  const messages=page.locator('article.player-message');
  await messages.first().tap();
  await button(page,'连选').tap();
  await messages.last().tap();
  await expect(page.locator('.batch-performance-tools')).toContainText('已选 3 条');
  await button(page,'单条编辑').tap();await button(page,'多选批量').tap();
  await expect(page.locator('.batch-performance-tools')).toContainText('已选 0 条');
});
