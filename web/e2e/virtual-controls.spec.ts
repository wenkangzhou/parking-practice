import {test,expect} from '@playwright/test';
import {referenceRoutes} from '../tests/reference-routes';

for(const [id,title] of [['parallel-right','侧方停车'],['reverse-bay-right','倒车入库']] as const){
  test(`${title}只用屏幕实体按钮完成`,async({page})=>{
    await page.clock.install();await page.goto('/');
    await page.locator(`[data-start="${id}"]`).click();await page.clock.pauseAt(Date.now()+60_000);
    for(const action of referenceRoutes[id]){
      if(action.input.center){await page.getByRole('button',{name:'方向回正',exact:true}).click();await page.clock.runFor(action.ticks*1000/60);continue;}
      const hold=Object.entries(action.input).find(([,value])=>value)?.[0];
      if(hold){await page.locator(`[data-hold="${hold}"]`).hover();await page.mouse.down();}
      await page.clock.runFor(action.ticks*1000/60);
      if(hold)await page.mouse.up();
    }
    await page.clock.runFor(200);
    await expect(page.locator('#result-card')).toBeVisible();
    await expect(page.locator('#result-collisions')).toHaveText('0');
    await expect(page.locator('#result-crossings')).toHaveText('0');
  });
}

test('方向盘可拖动、松开保持、回正，并可点击挡位',async({page})=>{
  await page.clock.install();await page.goto('/');await page.locator('[data-start="parallel-right"]').click();await page.clock.pauseAt(Date.now()+60_000);
  const wheel=page.getByRole('slider',{name:'虚拟方向盘，拖动转向'}),r=(await wheel.boundingBox())!;
  await page.mouse.move(r.x+r.width/2,r.y+12);await page.mouse.down();
  await page.mouse.move(r.x+r.width-12,r.y+r.height/2,{steps:8});await page.clock.runFor(700);await page.mouse.up();
  await expect(page.locator('#steering-label')).toContainText('向右');
  const value=await wheel.getAttribute('aria-valuenow');expect(Number(value)).toBeGreaterThan(50);
  await page.clock.runFor(500);await expect(wheel).toHaveAttribute('aria-valuenow',value!);
  await page.mouse.move(r.x+r.width/2,r.y+12);await page.mouse.down();
  for(let i=1;i<=12;i++){const angle=-Math.PI/2+i*Math.PI/8;await page.mouse.move(r.x+r.width/2+Math.cos(angle)*(r.width/2-12),r.y+r.height/2+Math.sin(angle)*(r.height/2-12));}
  await page.clock.runFor(700);await page.mouse.up();await expect(wheel).toHaveAttribute('aria-valuenow','100');
  await page.getByRole('button',{name:'方向回正',exact:true}).click();await page.clock.runFor(700);await expect(wheel).toHaveAttribute('aria-valuenow','0');
  await page.getByRole('button',{name:'切换前进挡',exact:true}).click();await expect(page.locator('#drive-label')).toHaveText('前进');
  await page.getByRole('button',{name:'切换倒车挡',exact:true}).click();await expect(page.locator('#drive-label')).toHaveText('倒车');
});

test('屏幕按钮支持键盘聚焦后长按与释放',async({page})=>{
  await page.clock.install();await page.goto('/');await page.locator('[data-start="parallel-right"]').click();await page.clock.pauseAt(Date.now()+60_000);
  const pedal=page.getByRole('button',{name:'按住行驶',exact:true});await pedal.focus();
  await page.keyboard.down('Space');await page.clock.runFor(600);await expect(pedal).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#speed')).not.toHaveText('0.0');await page.keyboard.up('Space');await page.clock.runFor(600);
  await expect(page.locator('#speed')).toHaveText('0.0');await expect(pedal).toHaveAttribute('aria-pressed','false');
});

for(const [width,height] of [[390,844],[844,390]]){
  test(`${width} × ${height} 虚拟控制台完整可见且按钮有触控尺寸`,async({page})=>{
    await page.setViewportSize({width,height});await page.goto('/');await page.locator('[data-start="parallel-right"]').click();
    for(const selector of ['.control-deck','#steering-wheel','[data-hold="left"]','[data-hold="right"]','[data-hold="drive"]','[data-hold="brake"]','[data-gear="D"]']){
      const r=(await page.locator(selector).boundingBox())!;expect(r.x).toBeGreaterThanOrEqual(0);expect(r.x+r.width).toBeLessThanOrEqual(width);expect(r.y+r.height).toBeLessThanOrEqual(height);
      if(selector!=='#steering-wheel'&&selector!=='.control-deck'){expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);}
    }
  });
}

test.describe('触屏双指操作',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  test('同时按住转向和行驶，取消触摸后不残留输入',async({page})=>{
    await page.clock.install();await page.goto('/');await page.locator('[data-start="parallel-right"]').tap();await page.clock.pauseAt(Date.now()+60_000);
    const left=(await page.locator('[data-hold="left"]').boundingBox())!,drive=(await page.locator('[data-hold="drive"]').boundingBox())!;
    const finger1={id:1,x:left.x+left.width/2,y:left.y+left.height/2},finger2={id:2,x:drive.x+drive.width/2,y:drive.y+drive.height/2};
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger1,finger2]});await page.clock.runFor(650);
    await expect(page.locator('[data-hold="left"]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('[data-hold="drive"]')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#steering-label')).toContainText('向左');await expect(page.locator('#speed')).not.toHaveText('0.0');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[finger1]});await page.clock.runFor(150);
    await expect(page.locator('[data-hold="left"]')).toHaveAttribute('aria-pressed','false');await expect(page.locator('[data-hold="drive"]')).toHaveAttribute('aria-pressed','true');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await page.clock.runFor(650);
    await expect(page.locator('#speed')).toHaveText('0.0');await expect(page.locator('[data-hold="drive"]')).toHaveAttribute('aria-pressed','false');
  });
});
