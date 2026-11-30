"""Build continuous display paths from already clipped, ODbL-licensed track segments.
Usage: python connect_tracks.py INPUT.json OUTPUT.js (input: cities, routes, geometry).
"""
import json
import math
import sys
from heapq import heappop, heappush
from pathlib import Path
import numpy as np
from scipy.spatial import Delaunay, QhullError, cKDTree

def connect(stops, paths):
    nodes = list(dict.fromkeys(tuple(p) for path in paths for p in path))
    if not nodes:
        return [stops, []]
    scale = np.array([math.cos(math.radians(np.mean([p[1] for p in stops]))), 1.0]) * 111
    tree = cKDTree(np.array(nodes) * scale)
    index = {p:i for i,p in enumerate(nodes)}
    anchors = []
    for p in stops:
        gap, nearest = tree.query(np.array(p) * scale)
        if gap <= 16:
            anchors.append(int(nearest))
        else:
            coord = tuple(p)
            if coord not in index:
                index[coord] = len(nodes)
                nodes.append(coord)
            anchors.append(index[coord])
    xy = np.array(nodes) * scale
    neighbors = [dict() for _ in nodes]
    def edge(a, b, real):
        if a == b or b in neighbors[a]:
            return
        length = np.linalg.norm(xy[a] - xy[b])
        cost = length if real else 6 * length + 0.1
        neighbors[a][b] = neighbors[b][a] = (cost, real)
    for path in paths:
        for a,b in zip(path,path[1:]):
            edge(index[tuple(a)], index[tuple(b)], True)
    try:
        for a,b,c in Delaunay(xy).simplices:
            for u,v in [(a,b),(b,c),(c,a)]: edge(int(u),int(v),False)
    except QhullError:
        order = sorted(range(len(nodes)),key=nodes.__getitem__)
        for a,b in zip(order,order[1:]): edge(a,b,False)
    output=[anchors[0]]
    measured=[]
    for start,end in zip(anchors,anchors[1:]):
        if start==end: continue
        dist={start:0}; prev={}; queue=[(0,start)]
        while queue:
            cost,u=heappop(queue)
            if cost!=dist[u]: continue
            if u==end: break
            for v,(weight,real) in neighbors[u].items():
                next_cost=cost+weight
                if next_cost<dist.get(v,float('inf')):
                    dist[v]=next_cost; prev[v]=u; heappush(queue,(next_cost,v))
        chain=[end]
        while chain[-1]!=start: chain.append(prev[chain[-1]])
        for v in reversed(chain[:-1]):
            measured.append(neighbors[output[-1]][v][1]); output.append(v)
    # Map original city nodes to their displayed station positions per route.
    return [[nodes[i] for i in output],measured,[nodes[i] for i in anchors]]

data=json.loads(Path(sys.argv[1]).read_text())
result={}
for r in data['routes']:
    stops=[data['cities'][n] for n in r['cities']]
    line=connect(stops,data['geometry'].get(r['name'],[]))
    assert len(line[0])>=2 and (not line[1] or len(line[1])==len(line[0])-1)
    result[r['name']]=line
Path(sys.argv[2]).write_text('// Derived from OpenStreetMap, ODbL 1.0. False edges are schematic.\nwindow.CONNECTED='+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n')
