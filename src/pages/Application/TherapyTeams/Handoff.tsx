import { history } from '@umijs/max';
import { Alert, Button, Space } from 'antd';
import { type Links, link, type Review } from './service';
import s from './Team.module.css';

export function Routes({
  links,
  team,
  day,
}: {
  links: Links;
  team?: string;
  day?: string;
}) {
  return (
    <Space wrap size={6}>
      {links.dispatch && team && (
        <Button
          size="small"
          onClick={() => history.push(link(links.dispatch || '', { team }))}
        >
          查看分派与交接
        </Button>
      )}
      {links.booking && (
        <Button
          size="small"
          onClick={() =>
            history.push(
              link(links.booking || '', { records: '1', date: day || '' }),
            )
          }
        >
          查看预约记录
        </Button>
      )}
      {links.shifts && (
        <Button
          size="small"
          onClick={() =>
            history.push(link(links.shifts || '', day ? { day } : {}))
          }
        >
          查看排班明细
        </Button>
      )}
    </Space>
  );
}

export default function Handoff({
  review,
  links,
  team,
  day,
}: {
  review: Review;
  links: Links;
  team?: string;
  day: string;
}) {
  const v = review.impact;
  return (
    <div className={s.stack}>
      <Alert
        showIcon
        type={review.blockers.length ? 'warning' : 'success'}
        title={
          review.blockers.length
            ? '请处理以下事项后重新预览'
            : '已通过变更检查，请确认后保存'
        }
        description={
          review.blockers.length
            ? review.blockers.join('；')
            : '本次仅更新治疗组资料，已有分派、预约和排班保持原样。'
        }
      />
      <div className={s.grid}>
        {[
          ['变动成员记录', v.changed],
          ['未完成任务', v.tasks],
          ['其中未来预约', v.bookings],
          ['需交接分派', v.assignments],
          ['涉及带教关系', v.mentoring],
          ['个人未来班次', v.slots],
          ['全组未结派工', v.dispatch],
        ].map(([label, n]) => (
          <div key={label} className={s.stat}>
            <span>{label}</span>
            <b>{n ?? '受限'}</b>
          </div>
        ))}
      </div>
      <span className={s.dim}>
        任务、预约和班次按受影响人员的可见记录统计。未结派工按全组统计。原有班次属于人员，转组不会自动转移业务。
      </span>
      {team && <Routes team={team} day={day} links={links} />}
    </div>
  );
}
