import type { Dataset, Series } from './model';
import { decisions, directions, stages } from './model';
import { Radar, TrendPlot } from './Plots';
export const printCss = `
@page{size:A4;margin:15mm}
.analysis-page{color:#172d42;font:14px/1.65 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere;max-width:790px;margin:0 auto;background:white}
.analysis-page h1{font-size:23px;text-align:center;letter-spacing:3px;line-height:1.4;margin:2px 0 14px}
.analysis-page h3{font-size:15px;color:#126459;border-left:3px solid #1a8377;padding-left:9px;margin:16px 0 8px;break-after:avoid}
.analysis-page header{text-align:center;letter-spacing:2px}
.analysis-page p{margin:6px 0;white-space:pre-wrap}
.analysis-page table{border-collapse:collapse;width:100%;font-size:13px;text-align:left}
.analysis-page th,.analysis-page td{padding:5px 7px;border:1px solid #afbfcc}
.analysis-page th{background:#f2f7f8;color:#244b55}
.analysis-page tr,.analysis-page figure{break-inside:avoid}
.analysis-page figure{display:flex;align-items:center;gap:4px;margin:5px 0}
.analysis-page figure svg{width:60%;max-height:205px}
.analysis-page figure svg:only-child{width:100%}
.analysis-page figure svg+svg{width:40%}
.analysis-page small{color:#536879;font-size:12px}
.analysis-page footer{margin-top:18px;border-top:1px solid #b4c5cf;padding-top:8px}
.analysis-page *{print-color-adjust:exact}
@media print{
 body{margin:0}
 .analysis-page{font-size:13px;line-height:1.45}
 .analysis-page h3{margin:12px 0 6px}
 .analysis-page table{font-size:12px}
 .analysis-page th,.analysis-page td{padding:4px 6px}
 .analysis-page footer{margin-top:10px;break-inside:avoid}
 .analysis-page p{orphans:2;widows:2}
}
`;
export function Sheet({ data, group: g }: { data: Dataset; group: Series }) {
  const first = g.points[g.baseline],
    last = g.points[g.points.length - 1];
  const radar =
    g.axes.length >= 3 &&
    g.axes.length <= 10 &&
    g.axes.every(
      (d, i) =>
        d.high > d.low &&
        first.dimensions[i] != null &&
        last.dimensions[i] != null,
    );
  return (
    <article className="analysis-page">
      <style>{printCss}</style>
      <header>{data.company}</header>
      <h1>康复疗效分析报告</h1>
      <table>
        <tbody>
          <tr>
            <th>姓名</th>
            <td>{data.patient_name || '—'}</td>
            <th>患者编号</th>
            <td>{data.patient}</td>
          </tr>
          <tr>
            <th>就诊编号</th>
            <td>{g.visit.slice(3)}</td>
            <th>疗程</th>
            <td>{g.episode || '按就诊查看'}</td>
          </tr>
          <tr>
            <th>量表</th>
            <td>
              {g.title} {g.version && 'V' + g.version}
            </td>
            <th>计分方向</th>
            <td>{directions[g.direction]}</td>
          </tr>
        </tbody>
      </table>
      <h3>评分变化</h3>
      <p>{g.summary}</p>
      {g.warning && <p>{g.warning}</p>}
      {g.points.length > 1 && (
        <figure>
          <TrendPlot series={g} index={g.points.length - 1} />
          {radar && <Radar series={g} index={g.points.length - 1} />}
        </figure>
      )}
      <small>
        按实际评估先后排列，间距不表示天数。
        {radar &&
          '雷达图蓝色虚线为基线，绿色实线为最近评估，外圈表示较高分值。'}
      </small>
      <table>
        <thead>
          <tr>
            <th>阶段</th>
            <th>实际评估时间</th>
            <th>总分</th>
            <th>评估人员</th>
            <th>报告编号</th>
          </tr>
        </thead>
        <tbody>
          {g.points.map((p) => (
            <tr key={p.name}>
              <td>{stages[p.stage]}</td>
              <td>{p.at?.slice(0, 16) || '未核实'}</td>
              <td>
                {p.score} {p.grade}
              </td>
              <td>{p.worker}</td>
              <td>{p.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!!g.axes.length && (
        <>
          <h3>维度得分</h3>
          <table>
            <thead>
              <tr>
                <th>维度</th>
                <th>基线</th>
                <th>最近评估</th>
                <th>理论范围</th>
              </tr>
            </thead>
            <tbody>
              {g.axes.map((d, i) => (
                <tr key={d.label + String(i)}>
                  <td>{d.label}</td>
                  <td>{first.dimensions[i] ?? '—'}</td>
                  <td>{last.dimensions[i] ?? '—'}</td>
                  <td>
                    {d.low} 至 {d.high}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {!!g.goals.length && (
        <>
          <h3>已关联康复目标</h3>
          {g.goals.map((r) => (
            <p key={r.name}>
              {r.title}　{r.observation} → {r.target}　
              {decisions[r.outcome || ''] || '待评价'}　{r.observed}
            </p>
          ))}
        </>
      )}
      <h3>最近评估结论与建议</h3>
      <p>{last.conclusion || '暂无结论'}</p>
      <p>{last.advice}</p>
      <footer>
        <small>
          量表指纹 {g.fingerprint.slice(0, 12)}　报告校验码{' '}
          {g.stamp.slice(0, 16)}
          <br />
          仅汇总当前授权范围内的可比记录。分值变化由临床人员结合实际情况解释。
        </small>
      </footer>
    </article>
  );
}
