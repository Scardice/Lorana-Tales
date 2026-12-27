import { expect, test, type Page } from '@playwright/test';

test.use({viewport:{width:375,height:810},isMobile:true,hasTouch:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const rows=(page:Page)=>page.locator('article.story-message');
const composer=(page:Page)=>page.locator('.story-composer-input');
async function batch(page:Page,index:number){
  const row=rows(page).nth(index);
  await row.getByRole('button',{name:'消息操作'}).tap();
  await row.getByRole('menuitem',{name:'多插'}).tap();
}
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>document.cookie='lorana_tutorial_prompt_seen=1; Path=/');
  await page.goto('/story');
  await page.locator('.story-page>input[type=file]').setInputFiles('web/public/tutorials/characters.ssp');
  await expect(rows(page)).toHaveCount(6);
});

test('reply and role dock stay usable when rotating with the keyboard open',async({page})=>{
  await rows(page).first().locator('.bubble').tap();
  await button(page,'引用').tap();
  await composer(page).tap();
  await page.keyboard.insertText('横竖切换不丢失');
  for(const [width,height] of [[375,350],[810,240],[375,350],[810,245],[375,350]]){
    await page.setViewportSize({width,height});
    await expect(page.locator('.global-workbar')).toBeHidden();
    await expect(button(page,'发送')).toBeInViewport({ratio:0.99});
    await expect(page.locator('.character-dock')).toBeInViewport({ratio:0.98});
    await expect.poll(()=>page.locator('.story-editor main').evaluate(el=>el.clientHeight)).toBeGreaterThan(50);
    await expect(composer(page)).toHaveText('横竖切换不丢失');
  }
  await button(page,'发送').tap();
  await page.setViewportSize({width:375,height:810});
  await expect(page.locator('.global-workbar')).toBeVisible();
  await expect(rows(page)).toHaveCount(7);
  await expect(rows(page).last()).toContainText('横竖切换不丢失');
});
test('rotation with browser chrome keeps the entire role bar and restores headers on close',async({page})=>{
  await page.setViewportSize({width:360,height:656});
  await rows(page).first().locator('.bubble').tap();
  await button(page,'引用').tap();
  await composer(page).tap();
  await page.keyboard.insertText('回复草稿');
  await page.setViewportSize({width:360,height:334});
  await expect(page.locator('.global-workbar')).toBeHidden();
  await page.setViewportSize({width:800,height:224});
  await expect(page.locator('.character-dock')).toBeInViewport({ratio:0.99});
  await expect(button(page,'发送')).toBeInViewport({ratio:0.99});
  await page.setViewportSize({width:800,height:330});
  await expect(page.locator('.global-workbar')).toBeVisible();
  await expect.poll(()=>page.locator('.story-editor main').evaluate(el=>el.clientHeight)).toBeGreaterThan(75);
  await expect(composer(page)).toHaveText('回复草稿');
});
test('compact controls follow a deliberate bubble tap, not transient blur',async({page})=>{
  await composer(page).tap();await page.keyboard.insertText('草稿');
  await page.setViewportSize({width:375,height:360});
  await expect(page.locator('.global-workbar')).toBeHidden();
  await rows(page).first().locator('.bubble').tap();
  await expect(page.locator('.studio-inspector')).toBeVisible();
  await button(page,'修改').tap();
  await expect(page.locator('.message-edit-sheet textarea')).toBeFocused();
  await button(page,'关闭编辑').tap();
  await composer(page).tap();
  await expect(page.locator('.studio-inspector')).toBeHidden();
  await expect(composer(page)).toHaveText('草稿');
});
test('landscape multi tool leaves room to tap rows and preserves selection',async({page})=>{
  await button(page,'演出编辑').tap();
  await button(page,'多选批量').tap();
  for(const [width,height] of [[810,375],[740,320],[640,360]]){
    await page.setViewportSize({width,height});
    await expect.poll(()=>page.evaluate(()=>{
      const bounds=(sel:string)=>document.querySelector(sel)!.getBoundingClientRect();
      return bounds('.player>footer').top-bounds('.performance-tools').bottom;
    })).toBeGreaterThan(115);
    await expect(button(page,'批量参数')).toBeVisible();
  }
  await page.locator('article.player-message').first().tap();
  await button(page,'批量参数').tap();
  await expect(page.locator('.batch-performance-tools .n-select').first()).toBeVisible();
  await button(page,'收起参数').tap();
  await expect(page.locator('.batch-performance-tools')).toContainText('已选 1 条');
  await page.setViewportSize({width:375,height:810});
  await expect(page.locator('.batch-performance-tools .n-select').first()).toBeVisible();
});
for(const kind of ['image','audio']) test(kind+' upload keeps its original role and anchor across batch sessions',async({page})=>{
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>release=resolve);
  await page.route('**/api/editor/resources',async r=>{await gate;await r.fulfill({json:{id:'held',url:'/fixture-'+kind}})});
  await page.route('**/fixture-'+kind,r=>r.fulfill({contentType:kind==='image'?'image/svg+xml':'audio/wav',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'}));
  await button(page,'选择角色 洛拉').tap();
  await batch(page,0);
  const pending=page.waitForRequest(r=>r.url().endsWith('/api/editor/resources'));
  await page.locator('input[type=file][accept="'+kind+'/*"]').first().setInputFiles({
    name:kind==='image'?'photo.svg':'voice.wav',mimeType:kind==='image'?'image/svg+xml':'audio/wav',buffer:Buffer.from('fixture')
  });
  await pending;
  await button(page,'退出多插').tap();
  await button(page,'选择角色 诺娅').tap();await batch(page,3);
  release();
  await expect(rows(page)).toHaveCount(7);
  await expect(rows(page).nth(1)).toHaveClass(/story-message--left/);
  await expect(rows(page).nth(1).locator(kind==='image'?'.story-image':'.audio-content')).toHaveCount(1);
  await composer(page).tap();await page.keyboard.insertText('新位置');await button(page,'发送').tap();
  await expect(rows(page).nth(5)).toContainText('新位置');
  await expect(rows(page).nth(5)).toHaveClass(/story-message--right/);
});
test('deleting a different layer retains the active effect and delay through save',async({page})=>{
  await button(page,'演出编辑').tap();
  const row=page.locator('article.player-message').first();
  await row.tap();
  const form=page.locator('.performance-modal>form');
  await form.getByPlaceholder('跟随默认').first().fill('9000');
  await form.locator('.add-effect-segment').tap();await form.locator('.add-effect-segment').tap();
  const layers=form.locator('.message-effect-stack__list article');
  await layers.nth(1).locator('input').fill('750');
  await button(page,'选择特效').tap();
  const picker=page.locator('.effect-selection-modal');
  await picker.getByRole('button',{name:'屏幕特效'}).tap();
  await picker.getByRole('button',{name:/中心绽放/}).tap();
  await picker.getByRole('button',{name:'完成',exact:true}).tap();
  await layers.first().getByText('删除',{exact:true}).tap();
  await expect(layers.first().locator('input')).toHaveValue('750');
  await expect(form.locator('.message-effect-config')).toContainText('中心绽放');
  await button(page,'保存').tap();await expect(form).toBeHidden();
  await row.tap();
  await expect(layers.first().locator('input')).toHaveValue('750');
  await expect(form.locator('.message-effect-config')).toContainText('中心绽放');
});
