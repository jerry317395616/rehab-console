import { ClearOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Input } from 'antd';
import { useState } from 'react';
import ui from './intake.module.css';

export default function DirectorySearch({
  label,
  placeholder,
  onSearch,
  onReset,
  active,
}: {
  label: string;
  placeholder?: string;
  onSearch: (keyword: string) => void;
  onReset: () => void;
  active: boolean;
}) {
  const [text, setText] = useState('');
  return (
    <>
      <form
        className={ui.quickSearch}
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(text.trim());
        }}
      >
        <Input
          type="search"
          variant="outlined"
          autoComplete="off"
          aria-label={label}
          placeholder={placeholder || label}
          value={text}
          allowClear
          suffix={
            <Button
              type="text"
              size="small"
              htmlType="submit"
              aria-label={`查询 · ${label}`}
              title="查询（Enter）"
              icon={<SearchOutlined aria-hidden="true" />}
            />
          }
          onChange={(event) => {
            setText(event.target.value);
            if (!event.target.value) onSearch('');
          }}
        />
      </form>
      {(active || text) && (
        <Button
          type="text"
          icon={<ClearOutlined aria-hidden="true" />}
          className={ui.reset}
          onClick={() => {
            setText('');
            onReset();
          }}
        >
          重置筛选
        </Button>
      )}
    </>
  );
}
