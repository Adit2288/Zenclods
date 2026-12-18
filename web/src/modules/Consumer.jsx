import React, { useEffect, useRef, useState } from 'react';
import { Barcode, ShoppingBag, ChartColumn, Camera } from 'lucide-react';
import { api, useApp, useQuery, Form, Input, csv, Empty, date } from '../ui';
import { Wizard, Queue } from '../Reports';

function Catalog() {
  const { me, go, notify } = useApp(),
    [item, set] = useState(),
    [scan, show] = useState(false),
    [barcode, code] = useState(''),
    [paid, price] = useState('');
  const video = useRef();
  const products = useQuery('products');
  useEffect(() => {
    if (!scan) return;
    let active = true,
      controls;
    async function start() {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (!active) return;
        controls = await new BrowserMultiFormatReader().decodeFromVideoDevice(
          undefined,
          video.current,
          (result) => {
            if (result && active) {
              code(result.getText());
              set(null);
              show(false);
            }
          },
        );
        if (!active) controls.stop();
      } catch {
        if (active) {
          notify('Camera unavailable. Enter the barcode.');
          show(false);
        }
      }
    }
    start();
    return () => {
      active = false;
      controls?.stop();
    };
  }, [scan]);
  return (
    <div className="split">
      <section>
        <h2>Price checker</h2>
        <p>
          Check against the catalog maintained by your administrator. A match does not certify
          authenticity.
        </p>
        <button onClick={() => show(!scan)}>
          <Camera />
          {scan ? 'Stop camera' : 'Scan barcode'}
        </button>
        {scan && <video ref={video} muted playsInline />}
        <Form
          submit="Check price"
          reset={false}
          save={async () => {
            set(null);
            set(
              await api('products/' + encodeURIComponent(barcode) + '?paid=' + encodeURIComponent(paid)),
            );
          }}
        >
          <Input
            name="barcode"
            label="Barcode"
            value={barcode}
            onChange={(e) => {
              code(e.target.value);
              set(null);
            }}
            inputMode="numeric"
          />
          <Input
            name="paid"
            label="Selling price · BDT"
            value={paid}
            type="number"
            min=".01"
            step=".01"
            required={false}
            onChange={(e) => {
              price(e.target.value);
              set(null);
            }}
          />
        </Form>
        {item && (
          <article>
            <h2>{item.name}</h2>
            <p>
              {item.manufacturer} · License {item.license_no}
            </p>
            <small>Source · {item.source_note}</small>
            <h3>MRP ৳{item.mrp}</h3>
            {item.extra != null && (
              <p>
                {item.extra > 0
                  ? 'Over MRP by ৳' + item.extra + '. Keep your receipt.'
                  : 'At or below the listed MRP.'}
              </p>
            )}
            {me.user_role === 'CITIZEN' && (
              <button
                onClick={() => {
                  sessionStorage.setItem(
                    'draftDN',
                    JSON.stringify({ barcode, paid, name: item.name, mrp: item.mrp }),
                  );
                  go('Complaints');
                }}
              >
                Start a complaint
              </button>
            )}
            {item.history.map((h, i) => (
              <small key={i}>
                {date(h.entered_at)} · ৳{h.mrp}
              </small>
            ))}
          </article>
        )}
      </section>
      <section>
        {me.user_role === 'ADMIN' && (
          <>
            <h2>Maintain catalog</h2>
            <Form
              submit="Save price version"
              key={item?.barcode}
              save={async (b) => {
                await api('products', b);
                set(null);
                return 'Product saved.';
              }}
            >
              {['barcode', 'name', 'manufacturer', 'license', 'source', 'mrp'].map((k) => (
                <Input
                  key={k}
                  name={k}
                  label={k === 'source' ? 'Source reference' : k.toUpperCase()}
                  defaultValue={item?.[{ license: 'license_no', source: 'source_note' }[k] || k]}
                />
              ))}
            </Form>
            <hr />
          </>
        )}
        <h2>Product directory</h2>
        <Empty rows={products} />
        {products?.map((p) => (
          <button
            key={p.barcode}
            className="row"
            onClick={() => {
              code(p.barcode);
              set(null);
            }}
          >
            {p.name}
            <small>
              {p.barcode} · ৳{p.mrp}
            </small>
          </button>
        ))}
      </section>
    </div>
  );
}
function Claim({ done, initial }) {
  const { areas } = useApp();
  return (
    <Wizard
      initial={initial}
      done={done}
      endpoint="complaints"
      steps={[
        [
          'Shop & jurisdiction',
          (d) => (
            <>
              <Input name="shop" label="Shop" defaultValue={d.shop} />
              <Input name="address" label="Address" defaultValue={d.address} />
              <Input
                name="district"
                label="District"
                options={areas.districts}
                defaultValue={d.district}
              />
            </>
          ),
        ],
        [
          'Price details',
          (d) => (
            <>
              <Input
                name="barcode"
                label="Catalog barcode (optional)"
                defaultValue={d.barcode}
                required={false}
              />
              <Input name="name" label="Product" defaultValue={d.name} />
              <Input
                name="mrp"
                label="Listed MRP"
                type="number"
                step=".01"
                min=".01"
                defaultValue={d.mrp}
              />
              <Input
                name="paid"
                label="Selling price"
                type="number"
                min=".01"
                step=".01"
                defaultValue={d.paid}
              />
            </>
          ),
        ],
        [
          'Complaint',
          (d) => (
            <>
              <em>Above MRP · ৳{Math.max(d.paid - d.mrp, 0).toFixed(2)}</em>
              <Input
                name="description"
                label="Describe the issue"
                type="textarea"
                defaultValue={d.description}
              />
            </>
          ),
        ],
      ]}
    />
  );
}
function Enforcement({ record }) {
  const { me } = useApp(),
    path = 'complaints/' + record.ref,
    r = useQuery(path);
  const phases = ['SUBMITTED', 'REVIEW', 'ACTION', 'RESOLVED'],
    i = phases.indexOf(record.phase);
  if (!r) return null;
  return (
    <article>
      <h3>{r.shop}</h3>
      <p>{r.address}</p>
      <small>
        {r.barcode || 'Self-reported MRP'} · ৳{r.paid} paid · ৳{r.extra} excess
      </small>
      <p>
        Fine ৳{r.fine} · Reward ৳{r.reward} · {r.reward_status}
      </p>
      {r.history.map((e) => (
        <small key={e.id}>
          {e.phase} · {e.reward_status} · {date(e.recorded_at)}
        </small>
      ))}
      {me.user_role === 'DNCRP' && i < 3 && (
        <Form
          key={r.history.length}
          submit="Record enforcement"
          save={async (b) => {
            await api(path, b, 'PATCH');
            return 'Investigation saved.';
          }}
        >
          <Input
            name="phase"
            label="Status"
            options={phases.slice(i, i + 2)}
            defaultValue={record.phase}
          />
          <Input name="action" label="Action taken" maxLength={600} />
          <Input name="fine" label="Fine in BDT" defaultValue={r.fine} />
          <Input name="reward" label="Reward in BDT" defaultValue={r.reward} />
          <Input
            name="rewardStatus"
            label="Reward status"
            options={['PENDING', 'APPROVED', 'DECLINED', 'DISBURSED']}
            defaultValue={r.reward_status}
          />
          <small>Record confirmed payments only. No money is transferred here.</small>
        </Form>
      )}
    </article>
  );
}
function Claims() {
  return <Queue consumer Editor={Claim} Extra={Enforcement} />;
}
function ConsumerStats() {
  const rows = useQuery('consumer-stats');
  return (
    <section>
      <div className="line">
        <h2>District totals</h2>
        <button onClick={() => csv('district-stats', rows)}>Export CSV</button>
      </div>
      <Empty rows={rows} />
      {rows?.map((r, i) => (
        <article key={i}>
          <b>
            {r.name} · {r.phase} · {r.total} filings
          </b>
          <p>
            Excess ৳{r.excess} · Fines ৳{r.fines} · Rewards ৳{r.rewards}
          </p>
        </article>
      ))}
    </section>
  );
}
export const pages = [
  ['Complaints', ShoppingBag, Claims, ['CITIZEN', 'DNCRP', 'ADMIN']],
  ['BSTI catalog', Barcode, Catalog, ['CITIZEN', 'DNCRP', 'ADMIN']],
  ['District totals', ChartColumn, ConsumerStats, ['DNCRP', 'ADMIN']],
];
