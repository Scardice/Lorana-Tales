import { expect, test, type Page } from '@playwright/test';

test.use({viewport:{width:375,height:810},hasTouch:true,isMobile:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const rows=(page:Page)=>page.locator('article.story-message');
const composer=(page:Page)=>page.locator('.story-composer-input');
async function start(page:Page,lines:string[]){
  await page.addInitScript(()=>document.cookie='lorana_tutorial_prompt_seen=1; Path=/');
  await page.goto('/story');
  for(const text of lines){
    await composer(page).tap();
    await page.keyboard.insertText(text);
    await button(page,'发送').tap();
  }
  await expect(rows(page)).toHaveCount(lines.length);
}
async function filter(page:Page){
  await page.locator('.composer-more__trigger').tap();
  await page.getByRole('button',{name:'过滤与删除'}).tap();
  await page.locator('.composer-more__panel article').filter({hasText:'场外发言'}).getByRole('switch').tap();
  await button(page,'关闭更多').tap();
  await expect(page.locator('.composer-more__panel')).toBeHidden();
}
test('reply sends on the first tap when the keyboard leaves 345px',async({page})=>{
  await start(page,['正文']);
  await rows(page).first().locator('.bubble').tap();
  await button(page,'引用').tap();
  await composer(page).tap();
  await page.keyboard.insertText('一次发出');
  await page.setViewportSize({width:375,height:345});
  await expect(page.locator('.global-workbar')).toBeHidden();
  await button(page,'发送').tap();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).last()).toContainText('一次发出');
  await expect(rows(page).last().locator('.reply-preview')).toContainText('正文');
  await page.setViewportSize({width:375,height:810});
  await expect(page.locator('.global-workbar')).toBeVisible();
});
test('keyboard closing during a touch keeps the target still until release',async({page})=>{
  await start(page,['原消息']);
  await rows(page).first().locator('.bubble').tap();
  await button(page,'引用').tap();
  await composer(page).tap();
  await page.keyboard.insertText('收起键盘时发送');
  await page.setViewportSize({width:375,height:350});
  await expect(page.locator('.global-workbar')).toBeHidden();
  const send=button(page,'发送');
  const box=(await send.boundingBox())!;
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
  await page.setViewportSize({width:375,height:810});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect((await send.boundingBox())!.y).toBeCloseTo(box.y,0);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('.global-workbar')).toBeVisible();
});
test('role switch keeps the compact canvas and draft',async({page})=>{
  await start(page,[]);
  await page.locator('.story-page>input[type=file]').setInputFiles('web/public/tutorials/characters.ssp');
  await rows(page).first().locator('.bubble').tap();
  await button(page,'引用').tap();
  await composer(page).tap();
  await page.keyboard.insertText('切换后发送');
  await page.setViewportSize({width:375,height:345});
  await expect(page.locator('.global-workbar')).toBeHidden();
  const canvas=page.locator('.story-editor main');
  const height=await canvas.evaluate(el=>el.clientHeight);
  await button(page,'选择角色 洛拉').tap();
  await expect(button(page,'选择角色 洛拉')).toHaveClass(/active/);
  await expect(page.locator('.global-workbar')).toBeHidden();
  expect(await canvas.evaluate(el=>el.clientHeight)).toBe(height);
  expect(height).toBeGreaterThan(95);
  await expect(composer(page)).toHaveText('切换后发送');
  await button(page,'发送').tap();
  await expect(rows(page).last()).toContainText('切换后发送');
});
test('search to arrangement survives focus loss at 390px',async({page})=>{
  await start(page,['正文一','正文二']);
  await button(page,'专业').tap();
  const search=page.getByPlaceholder('输入台词或角色名');
  await search.tap();await search.fill('#2');
  await page.setViewportSize({width:375,height:390});
  await search.press('Enter');
  await expect(page.locator('.studio-current')).toContainText('正文二');
  await button(page,'编排').tap();
  await expect(page.locator('.player')).toBeVisible();
});
test('hidden rows are removed from multi-selection before deletion',async({page})=>{
  await start(page,['正文一','（场外）','正文二']);
  await rows(page).first().locator('.bubble').tap();
  await button(page,'多选').tap();
  await rows(page).nth(1).locator('.bubble').tap();
  await filter(page);
  await expect(page.locator('.composer-batch')).toContainText('已选择 1 条');
  page.once('dialog',d=>d.accept());
  await page.getByTitle('批量删除').tap();
  await filter(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('（场外）');
});
test('hidden batch anchor pauses insertion, unfilter restores the original position',async({page})=>{
  await start(page,['正文一','（场外）','正文二']);
  await rows(page).nth(1).getByRole('button',{name:'消息操作'}).tap();
  await page.getByRole('menuitem',{name:'多插'}).tap();
  await filter(page);
  await expect(page.locator('.composer-batch')).toContainText('多插暂停');
  await expect(button(page,'插入文件')).toBeDisabled();
  await composer(page).tap();await page.keyboard.insertText('插入正文');
  await expect(button(page,'发送')).toBeDisabled();
  await composer(page).press('Control+Enter');
  await expect(rows(page)).toHaveCount(2);
  await filter(page);
  await button(page,'发送').tap();
  await expect(rows(page).locator('.bubble')).toHaveText(['正文一','（场外）','插入正文','正文二']);
});
test('untouched save and save-next keep redo and inherited stream setting',async({page})=>{
  await start(page,['第一句','第二句','第三句']);
  await button(page,'撤销').tap();await button(page,'演出编辑').tap();
  const messages=page.locator('article.player-message');
  await messages.first().tap();
  await button(page,'保存并下一条').tap();
  await expect(page.locator('.arrangement-heading')).toContainText('第二句');
  await button(page,'保存').tap();
  await expect(page.locator('.performance-modal')).toBeHidden();
  await expect(button(page,'重做')).toBeEnabled();
  await expect(messages.first()).not.toContainText('整条');
  await button(page,'重做').tap();
  await expect(messages).toHaveCount(3);
});
