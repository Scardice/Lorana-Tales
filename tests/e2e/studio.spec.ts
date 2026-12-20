import {expect,test} from '@playwright/test';
import {resolve} from 'node:path';

for(const width of [390,1360])test('studio preserves context at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.addInitScript(()=>{document.cookie='lorana_tutorial_prompt_seen=1; Path=/';});
  await page.goto('/story');
  await page.locator('.story-page>input[type=file]').setInputFiles(resolve('web/public/tutorials/characters.ssp'));
  const first=page.locator('article.story-message').first();
  await expect(first).toBeVisible();
  await first.locator('.bubble').click();
  await expect(first).toHaveClass(/studio-current/);
  expect(await page.evaluate(()=>document.activeElement?.tagName)).not.toBe('TEXTAREA');
  await page.getByRole('button',{name:'专业',exact:true}).click();
  const jump=page.getByPlaceholder('输入台词或角色名');
  await jump.fill('气泡颜色');
  await jump.press('Enter');
  await expect(page.locator('.studio-current')).toContainText('气泡颜色');
  await page.getByRole('button',{name:'切换明暗主题'}).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const id=await page.locator('.studio-current').getAttribute('data-id');
  if(width>980){
    await page.locator('.studio-inspector').getByText('修改',{exact:true}).click();
    await page.locator('.bubble textarea').fill('暂存内容');
  }
  await page.locator('.studio-inspector').getByText('编排',{exact:true}).click();
  await expect(page.locator('.performance-tools')).toBeVisible();
  await page.getByRole('button',{name:'录制演出',exact:true}).click();
  await expect(page.locator('.performance-modal')).toContainText('第 1–6 条，共 6 条');
  if(width===390){
    await page.getByRole('button',{name:'开始区间录制'}).click();
    await expect(page.getByRole('button',{name:'暂停录制'})).toBeVisible();
    await expect(page.locator('.player>header').getByText('← 返回',{exact:false})).toHaveCount(0);
    page.once('dialog',dialog=>dialog.dismiss());
    await page.getByRole('button',{name:'退出不保存'}).click();
    await expect(page.getByRole('button',{name:'暂停录制'})).toBeVisible();
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'退出不保存'}).click();
  }else await page.getByRole('button',{name:'关闭录制设置'}).click();
  await expect(page.locator('.player-message[data-id="'+id+'"]')).toBeInViewport();
  await page.getByRole('button',{name:'← 返回',exact:true}).click();
  await expect(page.locator('.studio-current')).toHaveAttribute('data-id',id!);
  if(width>980){
    await page.locator('.pending-edit').click();
    await expect(page.locator('.bubble textarea')).toHaveValue('暂存内容');
  }
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(width);
});
for(const width of [360,1360])test('performance controls and draft lifecycle at '+width,async({browser})=>{
  const mobile=width===360;
  const page=await browser.newPage({viewport:{width,height:800},isMobile:mobile,hasTouch:mobile});
  try {
    await page.addInitScript(()=>{document.cookie='lorana_tutorial_prompt_seen=1; Path=/';});
    await page.goto('/story');
    await page.locator('.story-page>input[type=file]').setInputFiles(resolve('web/public/tutorials/characters.ssp'));
    await expect(page.locator('article.story-message').first()).toBeVisible();
    if(!mobile)await page.getByRole('button',{name:'切换明暗主题'}).click();
    await page.getByRole('button',{name:'演出编辑',exact:true}).click();
    const row=page.locator('article.player-message').first();
    await page.getByRole('button',{name:'界面设置',exact:true}).click();
    const settings=page.getByLabel('演出界面设置');
    const font=settings.locator('.deferred-setting-slider').filter({hasText:'字体大小'});
    const close=settings.getByRole('button',{name:'关闭界面设置'});
    await expect(font).toContainText('16px');
    await font.getByRole('slider').press('ArrowRight');
    await close.click();
    await expect(settings).toBeHidden();
    await page.getByRole('button',{name:'界面设置',exact:true}).click();
    await expect(font).toContainText('17px');
    await settings.evaluate(el=>{el.scrollTop=el.scrollHeight});
    await expect(close).toBeInViewport();
    if(mobile)await expect.poll(()=>settings.evaluate(el=>[el.clientWidth,el.clientHeight])).toEqual([width,800]);
    await close.click();
    await expect(settings).toBeHidden();
    const open=()=>mobile?row.tap():row.click();
    await open();
    const form=page.locator('.performance-modal>form');
    const duration=form.getByPlaceholder('跟随默认').first();
    await expect(duration).toBeVisible();
    const panels=form.locator('.message-effect-stack,.character-state-config,.token-timing,.token-segmenter,.n-input,.n-switch__rail,.n-base-selection');
    expect(await panels.count()).toBeGreaterThanOrEqual(6);
    expect(await panels.evaluateAll(nodes=>nodes.filter(el=>parseFloat(getComputedStyle(el).borderTopLeftRadius)>2).map(el=>el.className))).toEqual([]);
    expect(await row.locator('.bubble').first().evaluate(el=>parseFloat(getComputedStyle(el).borderTopRightRadius))).toBeGreaterThan(2);
    if(mobile){
      const footer=form.locator('.performance-modal__actions');
      await expect.poll(()=>footer.evaluate(el=>Math.abs(innerHeight-el.getBoundingClientRect().bottom))).toBeLessThan(2);
      await duration.tap();
      await expect(duration).toBeFocused();
    }
    await duration.fill('3700');
    await duration.dispatchEvent('keydown',{key:'Escape',isComposing:true,bubbles:true});
    await expect(form).toBeVisible();
    await form.getByText('取消',{exact:true}).click();
    await expect(form).toBeHidden();
    await open();
    await expect(duration).not.toHaveValue('3700');
    await duration.fill('3800');
    await form.getByText('保存',{exact:true}).click();
    await expect(form).toBeHidden();
    await open();
    await expect(duration).toHaveValue('3800');
  } finally {await page.close();}
});
test('IME candidate selection leaves the draft open and batch insertion accepts line breaks',async({page})=>{
  await page.addInitScript(()=>{document.cookie='lorana_tutorial_prompt_seen=1; Path=/';});
  await page.goto('/story');
  await page.locator('.story-page>input[type=file]').setInputFiles(resolve('web/public/tutorials/characters.ssp'));
  const row=page.locator('article.story-message').first();
  await row.locator('.bubble').dblclick();
  const draft=row.locator('textarea');
  await draft.fill('拼音候选');
  await draft.dispatchEvent('keydown',{key:'Enter',isComposing:true,bubbles:true});
  await expect(draft).toHaveValue('拼音候选');
  await draft.press('Escape');
  await row.getByRole('button',{name:'消息操作'}).click();
  await page.getByRole('menuitem',{name:'多插'}).click();
  const insert=page.locator('.story-composer-input');
  await expect(insert).toBeFocused();
  await page.keyboard.insertText('第一个片段');
  await insert.press('Shift+Enter');
  await page.keyboard.insertText('换行内容');
  await insert.press('Control+Enter');
  await expect(page.locator('.composer-batch')).toBeVisible();
  await expect(page.locator('.bubble').filter({hasText:'第一个片段'})).toContainText('换行内容');
  await page.keyboard.insertText('第二个片段');
  await insert.press('Control+Enter');
  await expect(page.locator('article.story-message .bubble').filter({hasText:/第[一二]个片段/})).toHaveCount(2);
});
test('legacy keeps its own shell',async({page})=>{
  await page.goto('/legacy');
  await expect(page.locator('.editor-router--legacy')).toBeVisible();
  await expect(page.locator('.studio-modes,.studio-inspector')).toHaveCount(0);
});
test('tutorial search crosses categories and clears on category selection',async({page})=>{
  await page.addInitScript(()=>{document.cookie='lorana_tutorial_prompt_seen=1; Path=/';});
  await page.goto('/story');
  await page.getByText('查看使用教程',{exact:false}).click();
  const search=page.getByLabel('搜索全部教程与知识点');
  await search.fill('引用');
  await expect(page.locator('.tutorial-grid')).toContainText('引用');
  await page.locator('.tutorial-categories button').first().click();
  await expect(search).toHaveValue('');
});
