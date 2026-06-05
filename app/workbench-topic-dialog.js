'use client';

const dialogCopy = {
  create: {
    eyebrow: '新建话题',
    title: '创建一个新的会议话题',
    description: '每个话题拥有独立的共享背景、角色对话和秘书纪要。',
    label: '话题标题',
    submit: '创建话题',
    busy: '创建中...',
  },
  rename: {
    eyebrow: '重命名话题',
    title: '修改当前话题名称',
    description: '只修改话题显示名称，不会改动对话、共享背景或纪要。',
    label: '话题标题',
    submit: '保存名称',
    busy: '保存中...',
  },
  delete: {
    eyebrow: '删除话题',
    title: '删除当前话题',
    description: '删除后，该话题下的共享背景、角色对话和秘书纪要都会一起删除。',
    submit: '确认删除',
    busy: '删除中...',
  },
};

export default function TopicDialog({
  mode,
  titleDraft,
  currentTopicTitle,
  busy,
  error,
  onTitleChange,
  onClose,
  onSubmit,
}) {
  const copy = dialogCopy[mode];

  if (!copy) {
    return null;
  }

  const isDelete = mode === 'delete';
  const submitDisabled = busy || (!isDelete && !titleDraft.trim());

  return (
    <div className="topicDialogBackdrop" role="presentation">
      <section
        className="topicDialogPanel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="topic-dialog-title"
      >
        <div className="panelTitleRow">
          <div>
            <span>{copy.eyebrow}</span>
            <h2 id="topic-dialog-title">{copy.title}</h2>
          </div>
          <button
            type="button"
            className="iconButton"
            onClick={onClose}
            disabled={busy}
            aria-label="关闭话题弹窗"
            title="关闭"
          >
            ×
          </button>
        </div>

        <form className="topicDialogForm" onSubmit={onSubmit}>
          <p>{copy.description}</p>

          {isDelete ? (
            <div className="deleteWarning">
              <span>将删除</span>
              <strong>{currentTopicTitle || '当前话题'}</strong>
            </div>
          ) : (
            <label className="topicTitleField" htmlFor="topicTitleDraft">
              <span>{copy.label}</span>
              <input
                id="topicTitleDraft"
                value={titleDraft}
                disabled={busy}
                onChange={(event) => onTitleChange(event.target.value)}
                autoFocus
                maxLength={80}
                placeholder="例如：第二版本产品优化"
              />
            </label>
          )}

          {error ? <div className="errorState">{error}</div> : null}

          <div className="topicDialogActions">
            <button
              type="button"
              className="secondaryButton"
              onClick={onClose}
              disabled={busy}
            >
              取消
            </button>
            <button
              className={`primaryButton${isDelete ? ' dangerAction' : ''}`}
              type="submit"
              disabled={submitDisabled}
            >
              {busy ? copy.busy : copy.submit}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
