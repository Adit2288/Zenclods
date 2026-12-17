import React, { useState } from 'react';
import { useApp, api, Form, Input, Empty, csv, useQuery, date } from './ui';
export function Areas() {
  const { areas } = useApp();
  const [edit, select] = useState(null);
  return (
    <div className="split">
      <section>
        <h2>{edit ? 'Edit' : 'Add'} district</h2>
        <Form
          key={'d' + edit?.id}
          save={async (b) => {
            await api('admin/areas', {
              ...b,
              kind: 'district',
              ...(edit && !edit.district_id ? { id: edit.id } : {}),
            });
            select(null);
            return 'District saved.';
          }}
        >
          <Input name="name" label="District" defaultValue={!edit?.district_id ? edit?.name : ''} />
        </Form>
        <hr />
        <h2>{edit?.district_id ? 'Edit' : 'Add'} police station</h2>
        <Form
          key={'s' + edit?.id + edit?.district_id}
          save={async (b) => {
            await api('admin/areas', {
              ...b,
              kind: 'station',
              ...(edit?.district_id ? { id: edit.id } : {}),
            });
            select(null);
            return 'Station saved.';
          }}
        >
          <Input name="name" label="Thana name" defaultValue={edit?.district_id ? edit.name : ''} />
          <Input
            name="district"
            label="District"
            options={areas.districts}
            defaultValue={edit?.district_id}
          />
          <div className="pair">
            <Input label="Latitude" name="lat" type="number" step="any" defaultValue={edit?.lat} />
            <Input label="Longitude" name="lng" type="number" step="any" defaultValue={edit?.lng} />
          </div>
        </Form>
        {edit && <button onClick={() => select(null)}>Cancel editing</button>}
      </section>
      <section>
        <h2>Directory</h2>
        <p>Choose a district or station to edit it.</p>
        <Empty rows={areas.districts} />
        {areas.districts.map((d) => (
          <article key={d.id}>
            <button onClick={() => select(d)}>{d.name}</button>
            {areas.stations
              .filter((s) => s.district_id === d.id)
              .map((s) => (
                <button className="link" key={s.id} onClick={() => select(s)}>
                  {s.name}
                </button>
              ))}
          </article>
        ))}
      </section>
    </div>
  );
}
export function Users() {
  const rows = useQuery('admin/accounts'),
    { me, areas, act } = useApp();
  const [id, set] = useState(),
    [role, choose] = useState(),
    [q, search] = useState('');
  const u = rows?.find((r) => r.id === id);
  return (
    <div className="split">
      <section>
        <Input
          name="search"
          label="Search accounts"
          type="search"
          onChange={(e) => search(e.target.value.toLowerCase())}
          required={false}
        />
        {rows
          ?.filter((r) => (r.name + ' ' + r.email).toLowerCase().includes(q))
          .map((r) => (
            <button
              key={r.id}
              className="row"
              onClick={() => {
                set(r.id);
                choose(r.user_role);
              }}
            >
              <span>
                {r.name}
                <small>{r.email || 'Social account'}</small>
              </span>
              <em>{r.user_role}</em>
            </button>
          ))}
      </section>
      <section>
        {!u ? (
          <p>Choose an account to review.</p>
        ) : (
          <>
            <h2>{u.name}</h2>
            <p>
              NID {u.nid_tail ? '•••• ' + u.nid_tail : ''} · {u.nid_status}
            </p>
            {u.id !== me.id && (
              <>
                {u.nid_status === 'PENDING' && (
                  <article>
                    <p>
                      Only mark reviewed after an independent identity check. This is a manual record.
                    </p>
                    {['accept', 'reject'].map((review) => (
                      <button
                        key={review}
                        onClick={() =>
                          act(() => api('admin/accounts/' + id, { review }, 'PATCH'), 'Review saved.')
                        }
                      >
                        {review}
                      </button>
                    ))}
                  </article>
                )}
                <Form
                  key={id}
                  submit="Update permissions"
                  reset={false}
                  save={async (b) => {
                    await api('admin/accounts/' + id, b, 'PATCH');
                    return 'Updated. The user must sign in again.';
                  }}
                >
                  <Input
                    name="role"
                    label="Role"
                    options={['CITIZEN', 'POLICE', 'DNCRP', 'ADMIN']}
                    value={role}
                    onChange={(e) => choose(e.target.value)}
                  />
                  {role === 'POLICE' && (
                    <Input
                      name="station"
                      label="Station"
                      options={areas.stations}
                      defaultValue={u.station_id}
                    />
                  )}
                  {role === 'DNCRP' && (
                    <Input
                      name="district"
                      label="District"
                      options={areas.districts}
                      defaultValue={u.district_id}
                    />
                  )}
                </Form>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
export function Activity() {
  const rows = useQuery('admin/activity');
  return (
    <section>
      <button onClick={() => csv('activity', rows)}>Export latest 500</button>
      {rows?.map((r) => (
        <div className="row" key={r.id}>
          <span>
            {r.action_name} · {r.reference_id}
            <small>{r.name}</small>
          </span>
          <small>{date(r.happened_at)}</small>
        </div>
      ))}
    </section>
  );
}
export function Profile() {
  const { me, reload } = useApp();
  return (
    <section className="narrow">
      <h2>{me.name}</h2>
      <p>{me.email || 'Connected via a social account'}</p>
      <p>
        {me.user_role} · NID {me.nid_status}
      </p>
      {me.nid_status !== 'REVIEWED' && (
        <Form
          submit="Submit for review"
          save={async (b) => {
            await api('profile/nid', b);
            await reload();
            return 'Submitted for manual review.';
          }}
        >
          <Input label="National ID number" name="nid" inputMode="numeric" />
          <small>We save a keyed fingerprint and the last four digits for manual review.</small>
        </Form>
      )}
    </section>
  );
}
