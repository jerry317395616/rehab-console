import { diagnosisText } from './initial';
import styles from './Pathway.module.css';
import type { Goal } from './pathway';

function Evidence({ goal }: { goal: Goal }) {
  const problem = goal.initial_problem;
  const diagnosis = diagnosisText(problem);
  return (
    <div className={styles.goalTrace}>
      <div>
        <b>{goal.title}</b>
        {goal.target && ' · ' + goal.target}
      </div>
      {problem && (
        <details>
          <summary>
            初评依据　
            {[diagnosis, problem.title, problem.severity]
              .filter(Boolean)
              .join(' · ')}
          </summary>
          {diagnosis && <div>康复诊断　{diagnosis}</div>}
          <div>
            功能问题　
            {[problem.domain, problem.title, problem.severity, problem.priority]
              .filter(Boolean)
              .join(' · ')}
          </div>
          {goal.baseline_observation && (
            <div>基线表现　{goal.baseline_observation}</div>
          )}
          <div>
            评定结果　{problem.scale} {problem.score} 分 ·{' '}
            {problem.date.slice(0, 10)} · {problem.number}
          </div>
        </details>
      )}
    </div>
  );
}

type Props = {
  goals: Goal[];
  ids?: string[];
  selected?: string[];
  planOnly?: boolean;
};

export default function PlanEvidence({
  goals,
  ids,
  selected,
  planOnly,
}: Props) {
  const linked = ids?.length ? ids : selected?.length === 1 ? selected : [];
  if (!linked.length) return null;
  if (selected && linked.some((id) => !selected.includes(id))) {
    return (
      <div role="alert" className={styles.goalWarning}>
        方案目标已更改，请重新选择本项对应目标。
      </div>
    );
  }
  return (
    <div className={styles.planEvidence}>
      <span>{planOnly ? '方案级目标' : '对应目标'}</span>
      <div>
        {planOnly && <div>原方案未逐项指定目标</div>}
        {linked.map((id) => {
          const goal = goals.find((g) => g.name === id);
          return goal ? (
            <Evidence key={id} goal={goal} />
          ) : (
            <div key={id}>目标不可见，请核对权限</div>
          );
        })}
      </div>
    </div>
  );
}
