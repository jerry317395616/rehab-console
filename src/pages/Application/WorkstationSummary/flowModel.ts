import dayjs from 'dayjs';
import type { WindowFilter } from './departmentModel';

type Bucket = [string, string, 'done' | 'check' | 'other', string?];
type Metric = {
  title: string;
  unit: string;
  period: string;
  hint: string;
  action: string;
  buckets: Bucket[];
};
const contact: Bucket[] = [
  ['contacted', '已联系', 'done'],
  ['overdue', '逾期待联系', 'check'],
  ['failed', '未完成关闭', 'check'],
  ['today', '今日待联系', 'other'],
];
const visits: Bucket[] = [
  ['linked', '已关联疗程', 'done'],
  ['unlinked', '未见关联疗程', 'check', 'visits'],
];
export const definitions = {
  outpatient: {
    title: '门诊接诊',
    unit: '人次',
    period: '门诊接诊日',
    hint: '按已发生的门诊就诊去重，不含取消、急诊及住院接诊。仅统计当前可见的康复疗程。',
    action: '在患者登记与接诊中核对就诊状态，由接诊医师判断是否需要建立疗程。',
    buckets: visits,
  },
  inpatient: {
    title: '住院入科',
    unit: '人次',
    period: '入院日',
    hint: '统计已入院的住院记录，包括已出院患者。每次住院单独计算。',
    action: '在医生工作站核对住院来源及康复疗程。',
    buckets: [visits[0], ['unlinked', '未见关联疗程', 'check']],
  },
  chart: {
    title: '康复病历',
    unit: '人次',
    period: '接诊日或入院日',
    hint: '按就诊核对是否有当前可读、最新版已完成的康复病历。仅向有医生工作站权限且具备本机构医师身份的人员统计。',
    action:
      '由接诊医师在康复病历中核对书写和完成状态。此处不展示草稿或病历内容。',
    buckets: [
      ['completed', '已见完成病历', 'done'],
      ['missing', '未见完成病历', 'check', 'myVisits'],
    ],
  },
  baseline: {
    title: '初期评定',
    unit: '个疗程',
    period: '疗程建立日',
    hint: '按新建疗程统计。仅认可本疗程已关联、已提交且仍有效的初评。',
    action: '核对原评估报告与疗程的关联，再判断是否需要安排初评。',
    buckets: [
      ['assessed', '已关联初评', 'done'],
      ['missing', '未见有效初评', 'check', 'assess'],
    ],
  },
  planning: {
    title: '目标与治疗方案',
    unit: '个疗程',
    period: '疗程建立日',
    hint: '每个新建疗程只计一次。先核对目标，再核对是否有已生效、暂停、完成或终止的治疗方案。',
    action: '由医师在疗程与治疗计划中核对目标、方案及复核状态。',
    buckets: [
      ['planned', '已有目标和方案', 'done'],
      ['noGoal', '未见目标', 'check'],
      ['noPlan', '未见已生效过的方案', 'check'],
    ],
  },
  orders: {
    title: '医嘱分派与预约',
    unit: '条',
    period: '医嘱开始日',
    hint: '按开始日统计，参考医嘱质控的当前分派和预约状态。一条医嘱只归入一个类别。',
    action:
      '核对医嘱有效期、执行次数和分派。待预约时请同时核对排班与治疗资源。',
    buckets: [
      ['assigned', '无分派预约待办', 'done'],
      ['unassigned', '待分派', 'check', 'dispatch'],
      ['returned', '退回待处理', 'check', 'returned'],
      ['unbooked', '待预约', 'check', 'booking'],
      ['review', '待审核或核对', 'check'],
      ['other', '已停、计划停嘱或过期', 'other'],
    ],
  },
  arrival: {
    title: '到诊签到',
    unit: '次',
    period: '预约开始日',
    hint: '核对已到开始时间的非床旁预约，排除已取消任务。候诊、已叫号、已到场和团体已登记到场均计入已到诊。',
    action: '在治疗师工作站核对到场情况和过号、撤销或变更记录。',
    buckets: [
      ['arrived', '已登记到诊', 'done'],
      ['missing', '到诊待核实', 'check', 'tasks'],
      ['waiting', '时段内待到诊', 'other'],
    ],
  },
  booking: {
    title: '治疗任务',
    unit: '次',
    period: '预约开始日',
    hint: '仅统计已到开始时间的预约。超过预约结束时间仍为预约或接单状态的任务单列，需核对实际到诊与治疗情况。',
    action: '在治疗预约和治疗师工作站核对签到、接单、执行及未完成原因。',
    buckets: [
      ['completed', '任务完成', 'done'],
      ['overdue', '超时未完成', 'check', 'tasks'],
      ['missed', '未完成关闭', 'check'],
      ['upcoming', '时段内待完成', 'other'],
      ['cancelled', '已取消', 'other'],
    ],
  },
  execution: {
    title: '治疗记录提交',
    unit: '次',
    period: '实际治疗结束日',
    hint: '核对已结束执行与已提交治疗记录的患者、任务、机构、项目和医嘱。',
    action: '由执行治疗师在工作站核对待提交记录和任务关联。',
    buckets: [
      ['submitted', '已核实记录', 'done'],
      ['pending', '待提交或核对', 'check', 'Review'],
    ],
  },
  billing: {
    title: '治疗收费与结算',
    unit: '条记录',
    period: '实际治疗开始日',
    hint: '按可见的待收费与收费队列归集。按治疗记录计数，结清含已完成冲退的记录，不代表收入。',
    action: '由授权收费员在治疗收费中核对草稿、收款和退款状态。',
    buckets: [
      ['settled', '余额结清', 'done'],
      ['pending', '待收费', 'check', 'pending'],
      ['draft', '待审核', 'check', 'Draft'],
      ['unpaid', '待收款', 'check', 'Unpaid'],
      ['partial', '部分收款', 'check', 'PartlyPaid'],
      ['adjustment', '待退或待冲抵', 'check'],
    ],
  },
  review: {
    title: '中期复评',
    unit: '个节点',
    period: '计划复评日',
    hint: '按进行中疗程的生效方案统计，同一方案同日只计一次。匹配到中评报告仅表示有候选资料。',
    action: '由医师核对复评依据，再决定继续原方案或调整。',
    buckets: [
      ['matched', '有可核对的中评', 'done'],
      ['overdue', '逾期未匹配', 'check', 'assess'],
      ['today', '今日待复评', 'other'],
    ],
  },
  closure: {
    title: '疗程结案',
    unit: '个疗程',
    period: '实际结案日或计划结束日',
    hint: '分别统计期间已结案、计划结束日期在期间且仍在进行的疗程。',
    action: '核对终评、小结和未完成任务，再决定结案或后续安排。',
    buckets: [
      ['closed', '已结案', 'done'],
      ['overdue', '已过计划结束日', 'check'],
      ['today', '今日到期', 'other'],
    ],
  },
  outcome: {
    title: '终评与康复小结',
    unit: '个疗程',
    period: '实际结案日',
    hint: '核对已结案疗程关联的有效终评和归档小结。未发生治疗的疗程也计入，资料缺项需结合实际核对。',
    action: '在医生工作站查看疗程结案依据和小结归档情况。',
    buckets: [
      ['documented', '终评与小结齐全', 'done'],
      ['noFinal', '未见终评', 'check'],
      ['noSummary', '未见归档小结', 'check'],
      ['neither', '两项均未见', 'check'],
    ],
  },
  outpatientContact: {
    title: '门诊随访',
    unit: '个节点',
    period: '计划联系日',
    hint: '按已结案疗程的门诊随访节点统计。改期后按新日期归集。',
    action: '由本次接诊医师查看门诊随访计划及复诊提醒。',
    buckets: contact,
  },
  inpatientContact: {
    title: '出院随访',
    unit: '个节点',
    period: '计划联系日',
    hint: '按出院随访任务统计，已取消、已替代的任务不纳入。',
    action: '由随访负责人在出院随访中核对任务和联系记录。',
    buckets: contact,
  },
} satisfies Record<string, Metric>;
export type Stage = keyof typeof definitions;
export const keys = Object.keys(definitions) as Stage[];
export const metric = (k: Stage): Metric => definitions[k];
export type Daily = { date: string; counts: Record<string, number> };
export type Block =
  | { state: 'ok'; data: Daily[] }
  | { state: 'restricted' | 'limit' | 'unverified' };
export type FlowReport = {
  company: string;
  department: string;
  start: string;
  end: string;
  as_of: string;
  timezone: string;
  stages: Record<Stage, Block>;
};
export function validFlow(r: FlowReport, f: WindowFilter, zone: string) {
  if (
    !r ||
    r.company !== f.company ||
    !f.department ||
    r.department !== f.department ||
    r.timezone !== zone ||
    typeof r.as_of !== 'string' ||
    dayjs(r.as_of).format('YYYY-MM-DD HH:mm') !== r.as_of ||
    r.as_of.slice(0, 10) !== r.end ||
    dayjs(r.end)
      .subtract(f.days - 1, 'day')
      .format('YYYY-MM-DD') !== r.start ||
    !r.stages ||
    Object.keys(r.stages).length !== keys.length
  )
    return false;
  return keys.every((k) => {
    const part = r.stages[k];
    if (!part || typeof part !== 'object') return false;
    if (part.state !== 'ok')
      return (
        ['restricted', 'limit', 'unverified'].includes(part.state) &&
        Object.keys(part).length === 1
      );
    const buckets = metric(k).buckets;
    return (
      Array.isArray(part.data) &&
      part.data.length === f.days &&
      part.data.every(
        (d, i) =>
          d?.date === dayjs(r.start).add(i, 'day').format('YYYY-MM-DD') &&
          d.counts &&
          typeof d.counts === 'object' &&
          Object.keys(d.counts).length === buckets.length &&
          buckets.every(
            ([key]) =>
              Number.isSafeInteger(d.counts[key]) &&
              d.counts[key] >= 0 &&
              d.counts[key] <= 1_000_000,
          ),
      )
    );
  });
}
export function summarize(k: Stage, rows: Daily[]) {
  const result = {
    done: 0,
    check: 0,
    other: 0,
    total: 0,
    counts: {} as Record<string, number>,
  };
  for (const [key, , state] of metric(k).buckets) {
    const count = rows.reduce((s, r) => s + r.counts[key], 0);
    result.counts[key] = count;
    result[state] += count;
    result.total += count;
  }
  return result;
}
