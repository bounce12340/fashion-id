import { answerAlert, closeApp, createProfile, goTo, isVisible, launchApp, see, t, tap, tapIcon, type } from './app';
import { resetPhone } from './phone';

beforeEach(resetPhone);
afterEach(closeApp);

async function findMySize(unit: 'in' | 'cm', sizes: string[]): Promise<void> {
  await launchApp();
  await createProfile({ withPhoto: false, unit, sizes });
  await tap(t.home_checkSize);
  await tap(t.size_findMySize);
  await see(t.size_recommendedSize);
}

describe('建議尺碼', () => {
  it('91 / 71 / 96 cm：三個部位都在建議尺碼的範圍內', async () => {
    await findMySize('cm', ['91', '71', '96']);
    await see('• Your Bust (91 cm) fits the M range (90–95 cm).');
    await see('• Your Waist (71 cm) fits the M range (70–75 cm).');
    await see('• Your Hips (96 cm) fits the M range (95–100 cm).');
    expect(isVisible(/may feel (tight|loose)/)).toBe(false);
    expect(isVisible(/closest one/)).toBe(false);
    await see(t.size_disclaimer);
  });

  it('落在兩個尺碼之間的英吋數也有對應的尺碼', async () => {
    await findMySize('in', ['35.8', '27.8', '37.8']);
    expect(isVisible(/may feel (tight|loose)/)).toBe(false);
  });

  it('比最大尺碼還大時，說明只是最接近的尺碼', async () => {
    await findMySize('cm', ['130', '110', '135']);
    await see(t.size_outAbove.replace('{size}', 'XL'));
    expect(isVisible(/fits the XL range/)).toBe(false);
  });

  it('比最小尺碼還小時也一樣', async () => {
    await findMySize('cm', ['70', '52', '76']);
    await see(t.size_outBelow.replace('{size}', 'XS'));
  });
});

describe('自己輸入的尺碼表', () => {
  it('新增後可以用來比對，刪除後回到內建尺碼表', async () => {
    await findMySize('cm', ['91', '71', '96']);
    await tap(t.size_manageCharts);
    await tap(t.charts_add);
    await type(t.charts_name, 'Corner Shop');
    await tap(t.charts_save);
    await see(t.charts_errNoRows);

    // 表單預設三列，這家店只有一個尺碼。
    await tapIcon(`${t.charts_removeRow} 3`);
    await tapIcon(`${t.charts_removeRow} 2`);
    await type(`${t.charts_size} 1`, '38');
    await type(`${t.charts_size} 38 ${t.meas_bust} ${t.charts_min}`, '88');
    await type(`${t.charts_size} 38 ${t.meas_bust} ${t.charts_max}`, '92');
    await tap(t.charts_save);
    await see('Sizes: 1 · cm');

    await tap(t.common_close);
    await tap('Corner Shop');
    await see('• Your Bust (91 cm) fits the 38 range (88–92 cm).');

    await goTo('/size-charts');
    await tap(t.common_delete);
    await answerAlert(t.common_delete);
    await see(t.charts_empty);
    await tap(t.common_close);
    await see('• Your Bust (91 cm) fits the M range (90–95 cm).');
  });
});
