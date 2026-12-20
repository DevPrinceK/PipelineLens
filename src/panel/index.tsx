import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useNodesState,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { layout, type Job, type Request, type Snapshot } from '../model';
import './style.css';

declare function acquireVsCodeApi(): { postMessage(msg: Request): void };
const vscode = acquireVsCodeApi();
const send = (msg: Request) => vscode.postMessage(msg);

type Tile = Node<{ job: Job }, 'job'>;
function JobNode({ data: { job } }: NodeProps<Tile>) {
  return (
    <div className="tile">
      <Handle type="target" position={Position.Top} />
      <div className="line">
        <span className="glyph">&gt;_</span>
        <strong title={job.name}>{job.name}</strong>
        {job.condition && <small>if</small>}
        {job.matrix && <small>matrix</small>}
      </div>
      <div className="runner" title={job.runner}>
        {job.runner}
      </div>
      <div className="meta">
        <span>
          {job.steps.length} {job.steps.length === 1 ? 'step' : 'steps'}
        </span>
        <code>{job.id}</code>
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
const nodeTypes = { job: JobNode };

function Graph({ state }: { state: Snapshot }) {
  const [selected, setSelected] = useState('');
  const [nodes, setNodes, onNodesChange] = useNodesState<Tile>([]);
  const flow = state.workflow;
  useEffect(() => {
    if (!flow) return;
    const positions = layout(flow.jobs);
    setNodes(
      flow.jobs.map((job) => ({
        id: job.id,
        type: 'job',
        position: positions.get(job.id)!,
        data: { job },
        ariaLabel: job.name,
      })),
    );
  }, [flow, setNodes]);
  if (!flow)
    return (
      <div className="empty">
        <strong>Workflow unavailable</strong>
        <pre>{state.error}</pre>
      </div>
    );
  const selectedJob = flow.jobs.find((job) => job.id === selected);
  const edges = flow.jobs.flatMap((job) =>
    [...new Set(job.needs)]
      .filter((id) => flow.jobs.some((j) => j.id === id))
      .map((source) => ({
        id: source + ':' + job.id,
        source,
        target: job.id,
        type: 'smoothstep',
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
      })),
  );
  const reveal = (offset: number) => send({ type: 'reveal', version: state.version, offset });
  return (
    <>
      <header>
        <div className="brand">
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M4 5v10h9M4 10h6V5h3" />
            <circle cx="4" cy="4" r="2" />
            <circle cx="15" cy="5" r="2" />
            <circle cx="15" cy="15" r="2" />
          </svg>{' '}
          PipelineLens
        </div>
        <div className="filename">{state.filename}</div>
      </header>
      <div className="summary">
        <h1>{flow.title || state.filename}</h1>
        <div className="line">
          <span>{flow.jobs.length} jobs</span>
          {flow.triggers.map((trigger) => (
            <code key={trigger}>{trigger}</code>
          ))}
        </div>
      </div>
      <main>
        <div className="canvas">
          <ReactFlow
            nodes={nodes}
            nodeTypes={nodeTypes}
            edges={edges}
            onNodesChange={onNodesChange}
            nodesConnectable={false}
            onNodeClick={(_, node) => setSelected(node.id)}
            onNodeDoubleClick={(_, node) => reveal(node.data.job.offset)}
            onPaneClick={() => setSelected('')}
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.18, maxZoom: 1.1 }}
            minZoom={0.08}
          >
            <Background gap={20} size={1.1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        {selectedJob && (
          <aside>
            <div className="line">
              <h2>{selectedJob.name}</h2>
              <button onClick={() => reveal(selectedJob.offset)}>Go to YAML</button>
              <button aria-label="Close" onClick={() => setSelected('')}>
                ×
              </button>
            </div>
            {selectedJob.condition && <pre>if: {selectedJob.condition}</pre>}
            <h3>Steps</h3>
            {selectedJob.steps.map((step, i) => (
              <button className="step" key={i} onClick={() => reveal(step.offset)} title={step.detail}>
                <span>{i + 1}</span>
                <div>
                  {step.title}
                  {step.detail !== step.title && <code>{step.detail}</code>}
                </div>
              </button>
            ))}
          </aside>
        )}
      </main>
      <footer>Click a job to inspect steps. Double-click to open its YAML.</footer>
    </>
  );
}

function App() {
  const [state, setState] = useState<Snapshot>();
  useEffect(() => {
    const receive = ({ data }: MessageEvent<Snapshot>) => {
      if (data.type === 'snapshot') setState(data);
    };
    window.addEventListener('message', receive);
    send({ type: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);
  return state ? <Graph state={state} /> : null;
}
createRoot(document.getElementById('root')!).render(<App />);
