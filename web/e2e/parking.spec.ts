import { test, expect } from '@playwright/test';
import { referenceRoutes } from '../tests/reference-routes';

for(const [id,title] of [['parallel-right','侧方停车'],['reverse-bay-right','倒车入库']] as const){
  test(`${title}通过真实键盘完成停车`,async({page})=>{
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.clock.install();
    await page.goto('/');await expect(page.locator('#world canvas')).toBeVisible();
    await page.locator(`[data-start="${id}"]`).click();
    await expect(page.locator('#exercise-title')).toHaveText(title);
    await page.clock.pauseAt(Date.now()+60_000);
    await page.locator('#stage').focus();
    const codes={right:'d',left:'a',drive:'w',brake:'Space',center:'c'};
    for(const action of referenceRoutes[id]){
      const active=Object.keys(action.input).filter(key=>action.input[key as keyof typeof action.input]);
      for(const key of active)await page.keyboard.down(codes[key as keyof typeof codes]);
      await page.clock.runFor(action.ticks*1000/60);
      for(const key of active)await page.keyboard.up(codes[key as keyof typeof codes]);
    }
    await page.clock.runFor(200);
    await expect(page.locator('#result-card')).toBeVisible();
    await expect(page.locator('#result-collisions')).toHaveText('0');
    await expect(page.locator('#result-crossings')).toHaveText('0');
    expect(errors).toEqual([]);
    await page.getByRole('button',{name:'再练一次',exact:true}).click();
    await expect(page.locator('#result-card')).toBeHidden();
    await expect(page.locator('#gear-badge')).toHaveText('R');
    await expect(page.locator('#time')).toHaveText('00:00');
  });
}
test('双视角、暂停、换挡与场景切换保持状态正确',async({page})=>{
  await page.clock.install();
  await page.goto('/');await page.locator('[data-start="parallel-right"]').click();
  await expect(page.locator('#world canvas')).toBeVisible();
  await page.clock.pauseAt(Date.now()+60_000);await page.locator('#stage').focus();
  await page.keyboard.down('w');await page.clock.runFor(1000);await page.keyboard.up('w');
  await page.keyboard.press('1');await expect(page.locator('#toast')).toContainText('请先停车');
  await page.keyboard.down('Space');await page.clock.runFor(250);await page.keyboard.up('Space');
  await page.keyboard.press('1');await expect(page.locator('#gear-badge')).toHaveText('D');
  await page.keyboard.press('v');await expect(page.locator('[data-view="outside"]')).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Escape');await expect(page.locator('#pause-card')).toBeVisible();
  const time=await page.locator('#time').textContent();await page.clock.runFor(4000);await expect(page.locator('#time')).toHaveText(time!);
  await page.getByRole('button',{name:'继续练习',exact:true}).click();await expect(page.locator('#pause-card')).toBeHidden();
  await page.getByRole('button',{name:'返回练习场',exact:true}).click();
  await page.locator('[data-start="reverse-bay-right"]').click();await expect(page.locator('#exercise-title')).toHaveText('倒车入库');
  await expect(page.locator('#gear-badge')).toHaveText('R');await expect(page.locator('#time')).toHaveText('00:00');
});

test('1280 × 720 桌面窗口的驾驶控件完整可见',async({page})=>{
  await page.setViewportSize({width:1280,height:720});await page.goto('/');
  await page.locator('[data-start="parallel-right"]').click();
  for(const selector of ['.control-deck','[data-hold="drive"]','[data-hold="brake"]','[data-hold="left"]','[data-gear="R"]']){
    const box=await page.locator(selector).boundingBox();expect(box).not.toBeNull();expect(box!.y).toBeGreaterThanOrEqual(0);expect(box!.y+box!.height).toBeLessThanOrEqual(720);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('窄窗口可选择项目并看见操作区',async({page})=>{
  await page.setViewportSize({width:486,height:760});await page.goto('/');
  await expect(page.locator('[data-start="reverse-bay-right"]')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('[data-start="reverse-bay-right"]').click();
  const box=await page.locator('.control-deck').boundingBox();expect(box!.y+box!.height).toBeLessThanOrEqual(760);
});

test('鼠标按住驾驶、移出释放与连续重练',async({page})=>{
  await page.clock.install();await page.goto('/');await page.locator('[data-start="parallel-right"]').click();
  await page.clock.pauseAt(Date.now()+60_000);
  const drive=await page.locator('[data-hold="drive"]').boundingBox();
  await page.mouse.move(drive!.x+drive!.width/2,drive!.y+drive!.height/2);await page.mouse.down();
  await page.clock.runFor(1000);await expect(page.locator('#speed')).not.toHaveText('0.0');
  await page.mouse.move(5,5);await page.clock.runFor(600);await page.mouse.up();
  await expect(page.locator('#speed')).toHaveText('0.0');
  for(let i=0;i<20;i++)await page.locator('.scene-toolbar [data-action="reset"]').click();
  await expect(page.locator('#time')).toHaveText('00:00');await expect(page.locator('#collision-count')).toHaveText('0');
  for(let i=0;i<20;i++){
    await page.getByRole('button',{name:'返回练习场',exact:true}).click();
    await page.locator(`[data-start="${i%2?'parallel-right':'reverse-bay-right'}"]`).click();
  }
  await expect(page.locator('#gear-badge')).toHaveText('R');await expect(page.locator('#world canvas')).toHaveCount(1);
  await expect(page.locator('#time')).toHaveText('00:00');
});
