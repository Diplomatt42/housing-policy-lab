import atlas from '../assets/states-albers-10m.json' with {type:'json'};

// The Atlas file already uses US Albers with Alaska and Hawaii insets.
// Reconstruct each shared, delta-encoded TopoJSON arc once. The topojson-client
// convention ~i means the same arc in reverse, with its first join point shared.
export function stateShapes(states) {
  const {scale, translate} = atlas.transform;
  const arcs = atlas.arcs.map(deltas => {
    let x = 0, y = 0;
    return deltas.map(([dx,dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
  });
  const ringPoints = ring => ring.flatMap((index,i) =>
    (index < 0 ? arcs[~index].toReversed() : arcs[index]).slice(i ? 1 : 0));
  const geometries = new Map(atlas.objects.states.geometries.map(g => [g.id,g]));
  const path = points => 'M' + points.map(([x,y]) => Math.round(x*10)/10 + ',' + Math.round(y*10)/10).join('L') + 'Z';
  return new Map(states.map(state => {
    const geo = geometries.get(state.fips);
    if (!geo || state.name !== geo.properties.name) throw new Error('Missing boundary for ' + state.id);
    const polygons = geo.type === 'Polygon' ? [geo.arcs] : geo.arcs;
    // Fit the western Aleutians inside the frame without cropping the chain.
    const rings = polygons.flatMap(polygon => polygon.map(ringPoints)).map(points =>
      state.id === 'AK' ? points.map(([x,y]) => [4 + (x+58)*0.80,479 + (y-465)*0.80]) : points);
    return [state.id, {d:rings.map(path).join(''), rings}];
  }));
}

// Optical label positions in the projected artwork, not population centroids.
export const locations = {
  AL:[670,428], AK:[129,522], AZ:[207,385], AR:[562,391], CA:[80,291],
  CO:[331,291], CT:[884,190], DE:[856,261], DC:[828,267], FL:[791,522],
  GA:[733,429], HI:[317,586], ID:[201,156], IL:[616,271], IN:[664,266],
  IA:[538,228], KS:[458,310], KY:[695,324], LA:[570,470], ME:[919,99],
  MD:[833,255], MA:[895,171], MI:[683,185], MN:[521,136], MS:[619,433],
  MO:[560,309], MT:[284,101], NE:[439,241], NV:[140,248], NH:[894,141],
  NJ:[863,228], NM:[310,394], NY:[840,178], NC:[804,351], ND:[428,105],
  OH:[723,254], OK:[477,377], OR:[102,134], PA:[805,225], RI:[904,184],
  SC:[781,390], SD:[430,171], TN:[676,359], TX:[439,464], UT:[226,268],
  VT:[874,134], VA:[806,302], WA:[130,59], WV:[767,283], WI:[594,168],
  WY:[309,195]
};

// Label tabs leave a generous second hit area for narrow geographies.
export const tabs = {
  HI:[257,591], VT:[818,80], NH:[864,54], MA:[984,153], RI:[984,190], CT:[984,227],
  NJ:[973,264], DE:[963,301], MD:[951,338], DC:[938,375]
};

export function neighbor(id,direction) {
  const [dx,dy] = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[direction];
  const [x,y] = tabs[id] || locations[id];
  const scores = Object.keys(locations).map(k => {
    const [a,b] = tabs[k] || locations[k];
    const ahead = (a-x)*dx + (b-y)*dy, across = Math.abs((a-x)*dy-(b-y)*dx);
    return [k,ahead>0 ? ahead+2.1*across+across**2/ahead : Infinity];
  }).sort((a,b) => a[1]-b[1]);
  return Number.isFinite(scores[0][1]) ? scores[0][0] : id;
}
