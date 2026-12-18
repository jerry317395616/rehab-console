import { Alert, Button, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { MedicalPaper } from '../MedicalPaper';
import type { PageContext } from '../MedicalPaper/paginate';
import { editorStyle } from '../MedicalPaper/style';
import css from './Chart.module.css';

// An opaque origin, no storage, no Drive document and no network requests by the editor.
const writerUrl = new URL(
  process.env.REHAB_WRITER_URL || '/console/physician-writer.js',
  location.origin,
);
const policy =
  "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'";
const src = `<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy};script-src ${writerUrl.origin}"><style>${editorStyle}</style><div id="writer"></div><script src="${writerUrl.href}"></script></html>`;

export function ReadOnly({
  html,
  context,
}: {
  html: string;
  context: PageContext;
}) {
  return (
    <div className={css.preview} style={{ display: 'flex', padding: 8 }}>
      <MedicalPaper
        html={html}
        embedded
        label="病历正文预览"
        context={context}
      />
    </div>
  );
}
export default function WriterFrame({
  initial,
  disabled,
  onChange,
  onSave,
  onReady,
}: {
  initial: string;
  disabled: boolean;
  onChange: (html: string) => void;
  onSave: (html: string) => void;
  onReady: (ready: boolean) => void;
}) {
  const [ready, setReady] = useState(false);
  const [attempt, retry] = useState(0);
  const [error, setError] = useState(false);
  const channel = useRef<MessagePort | undefined>(undefined);
  const last = useRef(initial);
  const callbacks = useRef({ onChange, onSave, onReady, disabled });
  callbacks.current = { onChange, onSave, onReady, disabled };
  useEffect(() => {
    channel.current?.postMessage({ type: 'editable', enabled: !disabled });
  }, [disabled]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!ready) setError(true);
    }, 15000);
    return () => clearTimeout(timer);
  }, [ready, attempt]);
  useEffect(
    () => () => {
      channel.current?.close();
    },
    [],
  );
  function connect(iframe: HTMLIFrameElement) {
    channel.current?.close();
    const { port1, port2 } = new MessageChannel();
    channel.current = port1;
    port1.onmessage = ({ data }) => {
      if (channel.current !== port1) return;
      if (data.type === 'mounted') {
        port1.postMessage({ type: 'open', html: last.current });
        return;
      }
      if (typeof data.html !== 'string') return;
      if (data.type === 'ready') {
        last.current = data.html;
        setReady(true);
        setError(false);
        callbacks.current.onReady(true);
        port1.postMessage({
          type: 'editable',
          enabled: !callbacks.current.disabled,
        });
      } else if (data.type === 'change' || data.type === 'save') {
        last.current = data.html;
        if (data.type === 'save') callbacks.current.onSave(data.html);
        else callbacks.current.onChange(data.html);
      }
    };
    // Only a capability is transferred with "*". The document flows over the private port.
    iframe.contentWindow?.postMessage('rehab-writer-start', '*', [port2]);
  }
  return (
    <div className={css.writer}>
      {!ready &&
        (error ? (
          <Alert
            type="error"
            showIcon
            title="Writer 加载失败，已保存的正文仍在服务器上。"
            action={
              <Button
                onClick={() => {
                  setError(false);
                  retry((v) => v + 1);
                }}
              >
                重新加载
              </Button>
            }
          />
        ) : (
          <Spin tip="加载 Writer">
            <div style={{ height: 200 }} />
          </Spin>
        ))}
      <iframe
        key={attempt}
        referrerPolicy="no-referrer"
        title="Frappe Writer 病历编辑器"
        sandbox="allow-scripts allow-downloads"
        onLoad={(e) => connect(e.currentTarget)}
        srcDoc={src}
        style={{
          display: ready ? 'block' : 'none',
          pointerEvents: disabled ? 'none' : undefined,
        }}
      />
    </div>
  );
}
