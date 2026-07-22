import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentDecision } from '@kisandrone/shared';

interface Props {
  decisions: AgentDecision[];
}

export function AgentLogPanel({ decisions }: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  // Auto-scroll to newest entry only if the user is already at the bottom.
  useEffect(() => {
    const el = bodyRef.current;
    if (el && stickToBottomRef.current) {
      el.scrollTop = 0; // newest entries are at the top (we prepend)
    }
  }, [decisions]);

  const onScroll = () => {
    const el = bodyRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollTop < 50;
  };

  return (
    <div className="panel__body" ref={bodyRef} onScroll={onScroll}>
      <div className="log">
        {decisions.length === 0 ? (
          <div className="log__empty">{t('labels.no_decisions_yet')}</div>
        ) : (
          decisions.map((d) => {
            const isTa = i18n.language === 'ta';
            return (
              <div className="log-entry" key={d.id} data-type={d.decisionType}>
                <div className="log-entry__head">
                  <span className="log-entry__type">
                    {t(`decision_type.${d.decisionType}`)}
                  </span>
                  <span className="log-entry__time">{formatTime(d.timestamp, t)}</span>
                </div>
                <div className="log-entry__reason">
                  {isTa ? d.reasoningTextTa : d.reasoningText}
                </div>
                {isTa && (
                  <div className="log-entry__reason-ta">{d.reasoningText}</div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function formatTime(
  ts: number,
  t: ReturnType<typeof useTranslation>['t'],
): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 2) return t('labels.now');
  return t('labels.seconds_ago', { s: diff });
}
