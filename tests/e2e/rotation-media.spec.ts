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

test('landscape download menu stays tappable across the sheet breakpoint',async({page})=>{
  await button(page,'演出编辑').tap();
  const trigger=page.locator('.player-download').getByRole('button',{name:'下载与导出'});
  await trigger.tap();
  const items=page.locator('.player-download nav button');
  await expect(items).toHaveCount(5);
  for(const [width,height] of [[810,375],[651,320],[650,340],[932,430],[375,810]]){
    await page.setViewportSize({width,height});
    await expect.poll(()=>items.evaluateAll(nodes=>nodes.every(node=>{
      const r=node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }))).toBe(true);
  }
  await page.setViewportSize({width:810,height:375});
  await items.last().tap();
  await expect(trigger).toHaveAttribute('aria-expanded','false');
});

test('keyboard close after rotation tolerates tall browser controls and repeated opens',async({page})=>{
  await composer(page).tap();
  await page.keyboard.insertText('保留草稿');
  const bar=page.locator('.global-workbar');
  for(const [width,height] of [[375,333],[810,200]]){
    await page.setViewportSize({width,height});
    await expect(bar).toBeHidden();
  }
  await page.setViewportSize({width:810,height:284});
  await composer(page).blur();
  await expect(bar).toBeVisible();
  await composer(page).tap();
  await page.setViewportSize({width:810,height:205});
  await expect(bar).toBeHidden();
  await page.setViewportSize({width:810,height:284});
  await expect(bar).toBeVisible();
  await page.setViewportSize({width:375,height:810});
  await expect(bar).toBeVisible();
  await expect(composer(page)).toHaveText('保留草稿');
});

test('landscape overlay keyboard follows the visual viewport without shrinking the page twice',async({page})=>{
  await page.setViewportSize({width:844,height:390});
  await composer(page).tap();
  await page.keyboard.insertText('输入中');
  const visualHeight=(height:number)=>page.evaluate(h=>{
    const viewport=window.visualViewport!;
    Object.defineProperty(viewport,'height',{configurable:true,value:h});
    viewport.dispatchEvent(new Event('resize'));
  },height);
  for(const height of [280,210,390,260,390]){
    await visualHeight(height);
    await expect.poll(()=>page.locator('.character-dock').evaluate(el=>Math.round(el.getBoundingClientRect().bottom))).toBe(height);
    await expect(page.locator('.global-workbar')).toBeVisible({visible:height===390});
    await expect(composer(page)).toHaveText('输入中');
  }
});

test('touch editing started in landscape keeps the draft and actions above the keyboard',async({page})=>{
  await page.setViewportSize({width:810,height:375});
  await rows(page).first().locator('.bubble').tap();
  await button(page,'修改').tap();
  const sheet=page.locator('.message-edit-sheet');
  const field=sheet.locator('textarea');
  await field.fill('横屏修改的草稿',{timeout:3500});
  for(const [width,height] of [[810,224],[375,350],[844,190],[810,224]]){
    await page.setViewportSize({width,height});
    await expect(field).toBeInViewport({ratio:0.98});
    await expect(button(page,'保存并下一条')).toBeInViewport({ratio:0.98});
    await expect(sheet.locator('.sheet-confirm')).toBeInViewport({ratio:0.98});
    await expect(sheet.locator('nav button.active small')).toBeInViewport({ratio:0.98});
    await expect(field).toHaveValue('横屏修改的草稿');
  }
  await button(page,'保存并下一条').tap();
  await expect(rows(page).first()).toContainText('横屏修改的草稿');
  await expect(field).not.toHaveValue('横屏修改的草稿');
});

test('collapsed batch tool discloses retained settings after changing selection',async({page})=>{
  await button(page,'演出编辑').tap();
  await button(page,'多选批量').tap();
  await page.setViewportSize({width:740,height:320});
  const bar=page.locator('.batch-performance-tools');
  const messages=page.locator('article.player-message');
  await messages.first().tap();
  await button(page,'批量参数').tap();
  await bar.locator('.n-select').nth(2).tap();
  await page.locator('.n-base-select-option').filter({hasText:'中心绽放'}).first().tap();
  await button(page,'收起参数').tap();
  await expect(bar.locator('.batch-summary')).toBeVisible();
  await expect(bar.locator('.batch-summary')).toContainText('中心绽放');
  await bar.getByRole('button',{name:'取消选择'}).tap();
  await expect(button(page,'应用')).toBeDisabled();
  await button(page,'单条编辑').tap();
  await button(page,'多选批量').tap();
  await messages.nth(1).tap();
  await expect(bar.locator('.batch-summary')).toContainText('中心绽放');
  await expect(button(page,'应用')).toBeEnabled();
  await page.setViewportSize({width:375,height:810});
  await expect(bar.locator('.batch-summary')).toBeHidden();
  await expect(bar.locator('.n-select').nth(2)).toContainText('中心绽放');
});

const svg='<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>';
for(const reverse of [false,true]) test('concurrent batch uploads keep file order, reverse completion='+reverse,async({page})=>{
  const gates:Array<()=>void>=[];
  await page.route('**/api/editor/resources',async r=>{
    const id='upload-'+gates.length;
    await new Promise<void>(resolve=>gates.push(resolve));
    await r.fulfill({json:{id,url:'/fixture-'+id}});
  });
  await page.route('**/fixture-upload-*',r=>r.fulfill({contentType:'image/svg+xml',body:svg}));
  await button(page,'选择角色 洛拉').tap();
  await batch(page,0);
  for(const name of ['A.svg','B.svg']){
    const index=gates.length;
    await page.locator('input[type=file][accept="image/*"]').first().setInputFiles({
      name,mimeType:'image/svg+xml',buffer:Buffer.from(svg)
    });
    await expect.poll(()=>gates.length).toBe(index+1);
  }
  const response=page.waitForResponse(r=>r.url().endsWith('/api/editor/resources'));
  gates[Number(reverse)]();
  await response;
  if(!reverse)await expect(rows(page)).toHaveCount(7);
  gates[Number(!reverse)]();
  await expect(rows(page)).toHaveCount(8);
  await composer(page).tap();
  await page.keyboard.insertText('后续文字');
  await button(page,'发送').tap();
  await expect(rows(page).nth(1).locator('.story-image')).toHaveAttribute('alt','A.svg');
  await expect(rows(page).nth(2).locator('.story-image')).toHaveAttribute('alt','B.svg');
  await expect(rows(page).nth(3)).toContainText('后续文字');
});

test('cancelled link verification cannot insert into or close a reopened dialog',async({page})=>{
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>release=resolve);
  await page.route('**/old.svg',async r=>{await gate;await r.fulfill({contentType:'image/svg+xml',body:svg})});
  await page.route('**/new.svg',r=>r.fulfill({contentType:'image/svg+xml',body:svg}));
  const modal=page.locator('.media-url-modal');
  const open=async(name:string)=>{
    await button(page,'添加资源').tap();
    await page.locator('.resource-add nav button').filter({hasText:'链接'}).tap();
    await modal.locator('input').fill(new URL('/'+name+'.svg',page.url()).href);
  };
  await button(page,'选择角色 洛拉').tap();
  await open('old');
  const pending=page.waitForRequest('**/old.svg');
  await button(page,'验证并添加').tap();
  await pending;
  await modal.getByText('取消').tap();
  await expect(modal).toBeHidden();
  await open('new');
  const completed=page.waitForResponse('**/old.svg');
  release();
  await completed;
  await button(page,'验证并添加').tap({timeout:3500});
  await expect(rows(page)).toHaveCount(7);
  await expect(rows(page).last().locator('.story-image')).toHaveAttribute('src',/new\.svg$/);
});
