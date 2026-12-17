import React from 'react';
import { MapPinned, Files } from 'lucide-react';
import { Input } from '../ui';
import { Wizard, Queue, Pin } from '../Reports';
import { IncidentMap, categories } from '../IncidentMap';
function Report({ done, initial }) {
  return (
    <Wizard
      done={done}
      endpoint="incidents"
      initial={initial}
      steps={[
        [
          'Incident type',
          (d) => (
            <>
              <Input
                name="kind"
                label="Report"
                options={[
                  { id: 'CR', name: 'Crime report' },
                  { id: 'GD', name: 'General diary' },
                ]}
                defaultValue={d.kind}
              />
              <Input name="category" label="Category" options={categories} defaultValue={d.category} />
            </>
          ),
        ],
        [
          'Location',
          (d) => (
            <>
              <Pin initial={d} />
              <Input name="landmark" label="Landmark" defaultValue={d.landmark} />
            </>
          ),
        ],
        [
          'Incident details',
          (d) => (
            <>
              <Input name="title" label="Title" defaultValue={d.title} />
              <Input
                name="occurred"
                label="Date and time in Bangladesh"
                type="datetime-local"
                defaultValue={d.occurred}
              />
              <Input
                name="weather"
                label="Weather"
                options={['Unknown', 'Clear', 'Rain', 'Fog', 'Storm', 'Cloudy']}
                defaultValue={d.weather || 'Unknown'}
              />
              <Input
                name="description"
                label="What happened?"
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
function Cases() {
  return <Queue Editor={Report} />;
}
export const pages = [
  ['Crime & GD', Files, Cases, ['CITIZEN', 'POLICE', 'ADMIN']],
  ['Crime map', MapPinned, IncidentMap, ['POLICE', 'ADMIN']],
];
