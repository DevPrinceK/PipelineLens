import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useReactFlow,
  useStore,
  useNodesInitialized,
  useNodesState,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  layout,
  type Job,
  type Request,
  type Snapshot,
  type Reply,
  type Preview,
  type Change,
} from '../model';
import { NewJob, JobEditor, Review } from './editor';
import './style.css';
import { Energy } from './energy';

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
        {job.stats ? (
          <>
            <span>Median {job.stats.medianSeconds}s</span>
            <span>
              {job.stats.failed}/{job.stats.samples} failed
            </span>
          </>
        ) : (
          <>
            <span>
              {job.steps.length} {job.steps.length === 1 ? 'step' : 'steps'}
            </span>
            <code>{job.id}</code>
          </>
        )}
      </div>
      {job.energy && (
        <div className={'energy ' + job.energy.verdict}>
          {job.energy.verdict} · {job.energy.deltaPct > 0 ? '+' : ''}
          {job.energy.deltaPct.toFixed(1)}%
        </div>
      )}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
const nodeTypes = { job: JobNode };

function FitGraph({ structure }: { structure: string }) {
  const { fitView } = useReactFlow();
  const width = useStore((s) => s.width);
  const height = useStore((s) => s.height);
  const ready = useNodesInitialized();
  useEffect(() => {
    if (!ready || !width || !height) return;
    void fitView({ padding: 0.12, maxZoom: 1.1 });
  }, [width, height, structure, ready, fitView]);
  return null;
}

function Graph({
  state,
  preview,
  error,
  dismiss,
}: {
  state: Snapshot;
  preview?: Preview;
  error?: string;
  dismiss: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const propose = (change: Change) => send({ type: 'preview', version: state.version, change });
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
        <button
          title="Import an energy report JSON file"
          onClick={() => send({ type: 'energy', version: state.version, action: 'load' })}
        >
          Import energy
        </button>
        <button onClick={() => send({ type: 'history', version: state.version })}>Run history</button>
        <button className="primary" onClick={() => setAdding(true)}>
          + Job
        </button>
      </header>
      {state.reportJob && (
        <div className="context">
          <span>Imported energy report · {state.reportJob}</span>
          <button onClick={() => send({ type: 'energy', version: state.version, action: 'clear' })}>
            Clear report
          </button>
        </div>
      )}
      {state.history && (
        <div className="context">
          <span>
            {state.history.repo} · {state.history.runs} recent runs · {state.history.matched} matching
            jobs
          </span>
          <button onClick={() => send({ type: 'history', version: state.version, clear: true })}>
            Clear history
          </button>
        </div>
      )}
      <div className="summary">
        <h1>{flow.title || state.filename}</h1>
        <div className="line">
          <span>{flow.jobs.length} jobs</span>
          {flow.triggers.map((trigger) => (
            <code key={trigger}>{trigger}</code>
          ))}
        </div>
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button onClick={dismiss}>Dismiss</button>
        </div>
      )}
      <main>
        {!!state.findings?.length && (
          <details className="findings">
            <summary>
              {state.findings.length} workflow {state.findings.length === 1 ? 'note' : 'notes'}
            </summary>
            {state.findings.map(({ id, level, message }, index) => (
              <button
                key={index}
                className="step"
                onClick={() => {
                  setAdding(false);
                  setSelected(id);
                  reveal(flow.jobs.find((job) => job.id === id)!.offset);
                }}
              >
                <span>{level}</span>
                {id}: {message}
              </button>
            ))}
          </details>
        )}
        <div className="canvas">
          <ReactFlow
            nodes={nodes}
            nodeTypes={nodeTypes}
            edges={edges}
            onNodesChange={onNodesChange}
            onConnect={({ source, target }) => propose({ kind: 'link', parent: source, job: target })}
            onNodeClick={(_, node) => {
              setAdding(false);
              setSelected(node.id);
            }}
            onNodeDoubleClick={(_, node) => reveal(node.data.job.offset)}
            onPaneClick={() => {
              setAdding(false);
              setSelected('');
            }}
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.18, maxZoom: 1.1 }}
            minZoom={0.08}
          >
            <FitGraph structure={nodes.map((n) => n.id + ':' + n.data.job.needs.join(',')).join(';')} />
            <Background gap={20} size={1.1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        {adding ? (
          <NewJob onClose={() => setAdding(false)} propose={propose} />
        ) : (
          selectedJob && (
            <aside>
              <div className="line">
                <h2>{selectedJob.name}</h2>
                <button onClick={() => reveal(selectedJob.offset)}>Go to YAML</button>
                <button aria-label="Close" onClick={() => setSelected('')}>
                  ×
                </button>
              </div>
              {selectedJob.condition && <pre>if: {selectedJob.condition}</pre>}
              <JobEditor
                key={state.version + selectedJob.id}
                jobs={flow.jobs}
                job={selectedJob}
                propose={propose}
              />
              <Energy
                key={selectedJob.id}
                job={selectedJob}
                propose={propose}
                script={() => send({ type: 'energy', version: state.version, action: 'script' })}
              />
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
          )
        )}
      </main>
      {preview && (
        <Review
          patch={preview}
          cancel={dismiss}
          apply={() => {
            send({ type: 'apply', token: preview.token, version: preview.version });
            dismiss();
            setAdding(false);
          }}
        />
      )}
      <footer>Drag between ports to connect jobs. Double-click a job for YAML.</footer>
    </>
  );
}

function App() {
  const [state, setState] = useState<Snapshot>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState<string>();
  const dismiss = () => {
    setPreview(undefined);
    setError(undefined);
  };
  useEffect(() => {
    const receive = ({ data }: MessageEvent<Reply>) => {
      dismiss();
      if (data.type === 'snapshot') setState(data);
      if (data.type === 'preview') setPreview(data);
      if (data.type === 'error') setError(data.message);
    };
    window.addEventListener('message', receive);
    send({ type: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);
  return state ? <Graph state={state} preview={preview} error={error} dismiss={dismiss} /> : null;
}
createRoot(document.getElementById('root')!).render(<App />);
