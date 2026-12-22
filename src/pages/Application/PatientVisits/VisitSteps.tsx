import { Steps } from 'antd';
import ui from '../PatientIntake/intake.module.css';

export default function VisitSteps({ current }: { current: 0 | 1 | 2 }) {
  return (
    <Steps
      size="small"
      responsive={false}
      className={ui.flow}
      current={current}
      items={[
        { title: '核对患者' },
        { title: '填写接诊' },
        { title: '核对保存' },
      ]}
    />
  );
}
