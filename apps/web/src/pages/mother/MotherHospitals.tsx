import { osmLink, sortByDistance, type HospitalDto } from '@matruraksha/shared';
import L from 'leaflet';
import { LocateFixed, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import { Badge, Banner, Button, Card, Empty, PageHeader } from '../../components/ui';
import { useLocalList } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { getLocation, type Fix } from '../../lib/location';
import { useNetwork } from '../../lib/network';
import { useSession } from '../../lib/auth/session';
import { dial } from '../../lib/sos/service';

const icon = L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0f766e;border:3px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>', iconSize: [18, 18] });
const meIcon = L.divIcon({ className: '', html: '<div style="width:16px;height:16px;border-radius:50%;background:#2563eb;border:3px solid white;box-shadow:0 0 0 6px rgba(37,99,235,.25)"></div>', iconSize: [16, 16] });

/** Hospitals list works offline (synced cache); OpenStreetMap tiles need internet (seen tiles are cached by the PWA). */
export function MotherHospitals() {
  const { t } = useT();
  const online = useNetwork((s) => s.online);
  const role = useSession((s) => s.user?.role);
  const list = useLocalList<HospitalDto>('hospital', { order: 'asc' });
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(false);
  const hospitals = useMemo(() => (list.data ?? []).map((r) => r.data).filter((h) => h.isActive), [list.data]);
  const sorted = useMemo(() => (fix ? sortByDistance(fix, hospitals) : hospitals.map((h) => ({ ...h, distanceKm: NaN }))), [fix, hospitals]);
  const locate = async () => {
    setLocating(true);
    setFix(await getLocation(10_000));
    setLocating(false);
  };
  useEffect(() => void locate(), []);
  const center: [number, number] = fix ? [fix.latitude, fix.longitude] : hospitals[0] ? [hospitals[0].latitude, hospitals[0].longitude] : [12.3, 76.65];

  return (
    <div className="space-y-4">
      <PageHeader title={t('hospitals.title')} back={role === 'MOTHER' ? '/mother/more' : '/asha'} />
      {online && hospitals.length > 0 ? (
        <div className="h-64 overflow-hidden rounded-2xl ring-1 ring-line">
          <MapContainer center={center} zoom={12} className="h-full w-full" scrollWheelZoom={false}>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {fix && <Marker position={[fix.latitude, fix.longitude]} icon={meIcon} />}
            {hospitals.map((h) => <Marker key={h.id} position={[h.latitude, h.longitude]} icon={icon}><Popup>{h.name}</Popup></Marker>)}
          </MapContainer>
        </div>
      ) : (
        <Banner>{t('hospitals.mapOffline')}</Banner>
      )}
      {!fix && <Button variant="secondary" loading={locating} onClick={() => void locate()}><LocateFixed className="size-5" aria-hidden />{t('hospitals.useLocation')}</Button>}
      {fix && <h2 className="font-bold">{t('hospitals.nearby')}</h2>}
      {sorted.length === 0 ? <Empty>{t('hospitals.empty')}</Empty> : sorted.map((h) => (
        <Card key={h.id} className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold">{h.name}</p>
              <p className="text-sm text-muted">{t(`hospitals.type.${h.type}`)} · {h.address}</p>
            </div>
            {!Number.isNaN(h.distanceKm) && <Badge tone="brand">{t('hospitals.distance', { km: h.distanceKm.toFixed(1) })}</Badge>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {h.has24x7 && <Badge tone="green">{t('hospitals.open24x7')}</Badge>}
            {h.hasCEmONC && <Badge tone="green">{t('hospitals.cemonc')}</Badge>}
            {h.hasBloodBank && <Badge tone="green">{t('hospitals.bloodBank')}</Badge>}
          </div>
          <div className="flex gap-2">
            {h.phone && <Button size="sm" variant="secondary" onClick={() => void dial(h.phone!)}><Phone className="size-4" aria-hidden />{t('common.call')}</Button>}
            <a className="inline-flex min-h-10 items-center rounded-xl px-3 text-sm font-semibold text-brand-800 ring-1 ring-line" href={osmLink(h.latitude, h.longitude)} target="_blank" rel="noreferrer">{t('hospitals.directions')} ↗</a>
          </div>
        </Card>
      ))}
    </div>
  );
}
