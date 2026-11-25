import { expect, test, type Locator, type Page } from "@playwright/test";
import { createChallenge } from "altcha-lib/v1";

type Provider = "altcha" | "image";
const accountUser = {id:"focus-user",username:"focus-user",nickname:"焦点测试",email:"focus@example.test",group:"default",role:"user",mustChangePassword:false};
async function mockAccounts(page:Page, provider:Provider, authenticated=false) {
  let challenge=0, profileWrites=0;
  await page.addInitScript(()=>{document.cookie="lorana_tutorial_prompt_seen=1; Path=/; Max-Age=315360000";});
  await page.route("**/api/editor/config",route=>route.fulfill({json:{defaultMode:"story",storyModeEnabled:true,siteTitle:"Lorana Tales",showSiteTitle:true,logoUrl:"",faviconUrl:"",communityNotice:""}}));
  await page.route("**/api/account/**",async route=>{
    const pathname=new URL(route.request().url()).pathname;
    if(pathname.endsWith("/config"))return route.fulfill({json:{enabled:true,registrationEnabled:true,captchaProvider:provider}});
    if(pathname.endsWith("/me"))return route.fulfill({json:{authenticated,user:authenticated?accountUser:null,storage:{quotaBytes:1000000,usedBytes:0,projectCount:0,maxProjects:100,retentionDays:180}}});
    if(pathname.endsWith("/captcha/challenge"))return route.fulfill({json:{id:"focus-challenge-"+(++challenge),provider,image:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><text x="4" y="28">ABCDE</text></svg>',challenge:await createChallenge({hmacKey:"local-focus-test",maxNumber:100})}});
    if(pathname.endsWith("/captcha/verify"))return route.fulfill({json:{clearance:"focus-proof",mailClearance:"mail-proof"}});
    if(pathname.endsWith("/profile")){
      profileWrites++;
      if(!route.request().headers()["x-captcha-clearance"])return route.fulfill({status:403,json:{error:"captcha_required",scope:"profile-change"}});
      return route.fulfill({json:{user:{...accountUser,nickname:"Edited"}}});
    }
    return route.fulfill({json:pathname.endsWith("/effect-presets")?{items:[],folders:[],limit:100}:[]});
  });
  return ()=>profileWrites;
}
async function enter(page:Page,input:Locator,value:string,mobile:boolean) {
  // fill() writes the DOM value even when an erroneous focus trap blurs the input.
  // Exercise the actual pointer -> focus -> keyboard sequence instead.
  if(mobile)await input.tap();else await input.click();
  await expect(input).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(value);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(value);
}
for(const mobile of [true,false])test.describe(mobile?"mobile touch auth focus":"desktop auth focus",()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});
  for(const provider of ["altcha","image"] as const)for(const mode of ["password","code","register","reset"] as const){
    test(`${provider} ${mode}: all fields remain editable before/after verification and refresh`,async({page})=>{
      await mockAccounts(page,provider);
      await page.goto("/story");await page.locator(".account-trigger").click();
      const activate=(element:Locator)=>mobile?element.tap():element.click();
      if(mode==="code")await activate(page.getByRole("button",{name:"邮箱验证码",exact:true}));
      if(mode==="register")await activate(page.locator(".account-tabs button").filter({hasText:"注册"}));
      if(mode==="reset")await activate(page.locator(".account-tabs button").filter({hasText:"重置密码"}));
      const panel=page.getByRole("dialog",{name:"个人中心",exact:true}),form=panel.locator(".account-form");
      // A replaced challenge briefly coexists with its fading-out predecessor.
      const captcha=form.locator(".captcha-inline:not(.account-window-leave-active)").getByRole("group",{name:"人机验证",exact:true});
      await expect(captcha).toHaveCount(1);await expect(captcha).toBeVisible();await expect(captcha).not.toHaveAttribute("aria-modal","true");
      await expect(panel.getByRole("dialog")).toHaveCount(0);
      const fields=form.locator("label input");
      for(let i=0;i<await fields.count();i++){
        const field=fields.nth(i);
        const value=await field.evaluate(input=>input.type==="email"?"focus@example.test":input.type==="password"?"not-a-real-password":input.classList.contains("code-field__input")?"123456":"FocusUser");
        await enter(page,field,value,mobile);
      }
      if(provider==="altcha")await activate(captcha.locator("altcha-widget").getByText("I'm not a robot",{exact:true}));
      else {await enter(page,captcha.getByPlaceholder("输入图中的字符"),"ABCDE",mobile);await activate(captcha.getByRole("button",{name:"验证",exact:true}));}
      await expect(captcha.getByText("人机验证已通过",{exact:true})).toBeVisible();
      const first=fields.first(),previous=await first.inputValue();
      await enter(page,first,previous,mobile);
      await activate(captcha.getByRole("button",{name:"重新验证",exact:true}));
      await expect(captcha.getByText("人机验证已通过",{exact:true})).toHaveCount(0);
      await enter(page,first,previous,mobile);
      // The outer modal still traps focus and Escape still closes it.
      await panel.getByRole("button",{name:"关闭",exact:true}).focus();
      await page.keyboard.press("Shift+Tab");
      expect(await page.evaluate(()=>!!document.activeElement?.closest(".account-panel"))).toBe(true);
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();await expect(page.locator(".account-trigger")).toBeFocused();
    });
  }
  test("authenticated standalone captcha remains modal and restores the profile form",async({page})=>{
    const writes=await mockAccounts(page,"image",true);
    await page.goto("/story");await page.locator(".account-trigger").click();
    const myAccount=page.getByRole("button",{name:"我的",exact:true});
    if(mobile)await myAccount.tap();else await myAccount.click();
    const nickname=page.getByLabel("昵称",{exact:true});
    await enter(page,nickname,"Edited",mobile);
    await page.getByRole("button",{name:"保存个人资料",exact:true}).click();
    const dialog=page.getByRole("dialog",{name:"人机验证",exact:true});
    await expect(dialog).toBeVisible();await expect(dialog).toHaveAttribute("aria-modal","true");
    await expect(page.locator(".captcha-inline")).toHaveCount(0);
    await nickname.evaluate(input=>input.focus());
    expect(await page.evaluate(()=>document.activeElement?.getAttribute("aria-label"))).toBe("人机验证");
    await enter(page,dialog.getByPlaceholder("输入图中的字符"),"ABCDE",mobile);
    await dialog.getByRole("button",{name:"验证",exact:true}).click();
    await expect(dialog).toBeHidden();await expect(page.getByText("个人资料已保存",{exact:true})).toBeVisible();
    expect(writes()).toBe(2);
    await enter(page,nickname,"AfterChallenge",mobile);
  });
});
