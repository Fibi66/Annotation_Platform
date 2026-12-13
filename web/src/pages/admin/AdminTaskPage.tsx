import { useState } from 'react';
import type { TaskDetail } from '../../../../shared/api';
import { EventTimeline } from '../../components/History';
import { TaskLoader } from '../../components/TaskLoader';
import { AnswerHead, Guidelines, roundFact, TaskHeader } from '../../components/TaskBits';
import { RoleGate, useProject } from '../../project';
import { Workspace } from '../../workspace/Workspace';

/** One task as the admin sees it: the item, every round's answer and review, and the activity log. */
export function AdminTaskPage() {
  const { project } = useProject();
  return (
    <RoleGate role="admin">
      <TaskLoader backTo={`/p/${project.id}/admin?view=tasks`} backLabel="Tasks">
        {(detail, _reload, key) => <AdminTask key={key} detail={detail} />}
      </TaskLoader>
    </RoleGate>
  );
}

function AdminTask({ detail }: { detail: TaskDetail }) {
  const { project } = useProject();
  const { task, rounds } = detail;
  const [shown, setShown] = useState(rounds.at(-1)?.round ?? 0);
  const round = rounds.find((r) => r.round === shown);

  return (
    <div className="task-page">
      <TaskHeader
        id={task.id}
        status={task.status}
        facts={[<span className="mono">{detail.item.id}</span>, roundFact(task.round), task.workerName ?? 'Not assigned']}
        actions={<Guidelines text={project.definition.instructions} />}
      />
      <Workspace
        definition={project.definition}
        item={detail.item}
        media={detail.media}
        value={round?.result ?? {}}
        showAnswer={rounds.length > 0}
        answerHead={<AnswerHead rounds={rounds} shown={shown} onShow={setShown} withReview />}
        aside={detail.events ? <EventTimeline events={detail.events} /> : null}
      />
    </div>
  );
}
