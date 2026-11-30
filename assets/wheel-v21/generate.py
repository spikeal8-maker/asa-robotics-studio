#!/usr/bin/env python3
"""Local mounting additions to preserved v8/v9 plates; all CAD lengths are mm.

Only this directory is written. Original CAD and existing derivatives are inputs,
never regenerated. This is a geometric design check, not a fabrication approval.
"""
from pathlib import Path
import base64
import gzip
import hashlib
import itertools
import json
import math
import struct
import xml.etree.ElementTree as ET
from collections import Counter

import cadquery as cq
import ezdxf

OUT = Path(__file__).resolve().parent
REPO = OUT.parent.parent
MODELS = {}
FILES = {}
REPORT = {"revision": 21, "physicalTest": False, "units": "mm", "plates": {}}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def float32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


def closed_mesh(points, triangles, weld_limit):
    """Reconcile numeric CAD seams after the target Float32 conversion.

    Units are those of points; the caller limits welding to 2 nanometres.
    Original face-local vertex groups are retained for the visible hard edges.
    A collapsed collinear triangle is a T junction, not a hole to cap: split
    its opposite neighbour at the existing middle vertex. No new surface or
    arbitrary hole filling is allowed. Topology is asserted without tolerance.
    """
    points = [tuple(point) for point in points]
    input_vertices, input_triangles = len(points), len(triangles)
    canonical, mapping, cells = [], [], {}
    offsets = list(itertools.product((-1, 0, 1), repeat=3))
    maximum = 0.0
    for point in points:
        cell = tuple(math.floor(value / weld_limit) for value in point)
        best, distance = None, weld_limit * weld_limit
        for offset in offsets:
            for index in cells.get(tuple(cell[i] + offset[i] for i in range(3)), ()):
                candidate = sum((point[i] - canonical[index][i]) ** 2 for i in range(3))
                if candidate <= distance:
                    best, distance = index, candidate
        if best is None:
            best = len(canonical)
            canonical.append(point)
            cells.setdefault(cell, []).append(best)
        else:
            maximum = max(maximum, math.sqrt(distance))
        mapping.append(best)

    records, seen = [], set()
    collapsed, duplicates = 0, 0
    for triangle in triangles:
        raw = tuple(int(index) for index in triangle)
        ids = tuple(mapping[index] for index in raw)
        if len(set(ids)) < 3:
            collapsed += 1
            continue
        key = tuple(sorted(ids))
        if key in seen:
            duplicates += 1
            continue
        seen.add(key)
        records.append({"raw": raw, "ids": ids})

    def cross(ids):
        a, b, c = (canonical[index] for index in ids)
        u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
        return (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2],
                u[0] * v[1] - u[1] * v[0])

    splits = 0
    while True:
        flat = [i for i, record in enumerate(records) if cross(record["ids"]) == (0, 0, 0)]
        if not flat:
            break
        repaired = False
        for index in flat:
            ids = records[index]["ids"]
            edges = [(ids[i], ids[(i + 1) % 3]) for i in range(3)]
            edge = max(edges, key=lambda e: sum((canonical[e[0]][i] - canonical[e[1]][i]) ** 2 for i in range(3)))
            middle = next(vertex for vertex in ids if vertex not in edge)
            edge_set = set(edge)
            neighbours = [i for i, record in enumerate(records)
                          if i != index and edge_set.issubset(record["ids"])
                          and cross(record["ids"]) != (0, 0, 0)]
            if len(neighbours) != 1:
                continue
            neighbour = neighbours[0]
            record = records[neighbour]
            corner = next(i for i in range(3)
                          if {record["ids"][i], record["ids"][(i + 1) % 3]} == edge_set)
            a, b, c = (record["ids"][(corner + i) % 3] for i in range(3))
            ar, br, cr = (record["raw"][(corner + i) % 3] for i in range(3))
            # A fresh face-local copy keeps this vertex in its neighbour's
            # normal group rather than smoothing the cap into a side face.
            mr = len(points)
            points.append(canonical[middle])
            mapping.append(middle)
            records[neighbour] = {"ids": (a, middle, c), "raw": (ar, mr, cr)}
            records[index] = {"ids": (middle, b, c), "raw": (mr, br, cr)}
            splits += 1
            repaired = True
            break
        if not repaired:
            raise ValueError("Unresolved collinear CAD seam; refusing to fill a hole")

    edges = Counter(tuple(sorted((record["ids"][i], record["ids"][(i + 1) % 3])))
                    for record in records for i in range(3))
    directed = Counter((record["ids"][i], record["ids"][(i + 1) % 3])
                       for record in records for i in range(3))
    assert edges and all(count == 2 for count in edges.values()), "Non-manifold exported plate"
    assert all(count == directed[(b, a)] for (a, b), count in directed.items()), "Inconsistent winding"
    assert all(cross(record["ids"]) != (0, 0, 0) for record in records)
    used = sorted({index for record in records for index in record["raw"]})
    remap = {index: number for number, index in enumerate(used)}
    output_points = [canonical[mapping[index]] for index in used]
    output_triangles = [tuple(remap[index] for index in record["raw"]) for record in records]
    return output_points, output_triangles, {
        "inputVertices": input_vertices, "inputTriangles": input_triangles,
        "vertices": len(output_points), "triangles": len(output_triangles),
        "weldLimit": weld_limit, "maximumWeldDisplacement": maximum,
        "collapsedFacesRemoved": collapsed, "duplicateFacesRemoved": duplicates,
        "collinearTJunctionsSplit": splits, "boundaryEdges": 0, "nonManifoldEdges": 0,
        "zeroAreaFaces": 0, "windingConsistent": True, "watertight": True,
        "faceLocalNormalGroupsPreserved": True,
    }


def mesh_part(shape, name):
    vertices, triangles = shape.val().tessellate(.04, .1)
    # Validate the coordinates the scene actually receives, not just the
    # higher-precision OpenCascade solid. Distinct faces share exact seam bits.
    points = [(float32(v.x / 1000), float32(v.z / 1000), float32(-v.y / 1000)) for v in vertices]
    points, triangles, topology = closed_mesh(points, triangles, 2e-9)
    topology.update(units="m", linearDeflectionMm=.04, angularDeflectionRadians=.1)
    # Nine significant digits round-trip Float32 exactly without bloating the
    # standalone source with the 17-digit spelling of a binary32 in binary64.
    return {"name": name, "color": "#f2f3ef", "positions": [float(format(v, ".9g")) for p in points for v in p],
            "indices": [v for t in triangles for v in t]}, topology


def write_closed_stl(part, path):
    # STL stores Float32 millimetres, so validate that representation too.
    values = part["positions"]
    points = [(float32(float32(values[i]) * 1000), float32(-float32(values[i + 2]) * 1000),
               float32(float32(values[i + 1]) * 1000)) for i in range(0, len(values), 3)]
    indices = part["indices"]
    triangles = [indices[i:i + 3] for i in range(0, len(indices), 3)]
    points, triangles, topology = closed_mesh(points, triangles, 2e-6)
    payload = bytearray(b"ASA Robotics Studio v21 closed CAD tessellation; units mm".ljust(80, b" "))
    payload.extend(struct.pack("<I", len(triangles)))
    for triangle in triangles:
        a, b, c = (points[index] for index in triangle)
        u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
        normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        length = math.sqrt(sum(value * value for value in normal))
        assert length > 0
        payload.extend(struct.pack("<12fH", *(value / length for value in normal), *a, *b, *c, 0))
    path.write_bytes(payload)
    topology["units"] = "mm"
    return topology


def write_svg(doc, path, bounds):
    x0, y0, x1, y1 = bounds
    svg = ET.Element("svg", {"xmlns": "http://www.w3.org/2000/svg", "width": f"{x1-x0}mm",
                           "height": f"{y1-y0}mm", "viewBox": f"{x0} {-y1} {x1-x0} {y1-y0}"})
    ET.SubElement(svg, "title").text = "v21 mounting revision — black through cuts; blue 1 mm underside pockets; orange countersinks"
    for entity in doc.modelspace():
        layer = entity.dxf.layer
        color = "#2877aa" if layer == "POCKET_1MM" else "#aa6836" if layer == "COUNTERSINK_TOP_1P5MM" else "#000000"
        attributes = {"fill": "none", "stroke": color, "stroke-width": ".05"}
        if entity.dxftype() == "CIRCLE":
            attributes.update(cx=str(entity.dxf.center.x), cy=str(-entity.dxf.center.y), r=str(entity.dxf.radius))
            ET.SubElement(svg, "circle", attributes)
        elif entity.dxftype() == "LWPOLYLINE":
            points = list(entity.get_points("xy"))
            attributes["points"] = " ".join(f"{x},{-y}" for x, y in points)
            ET.SubElement(svg, "polygon" if entity.closed else "polyline", attributes)
    ET.ElementTree(svg).write(path, encoding="unicode")


def add_plate(key, source, output_name, tt=False, side_shift=0):
    source = REPO / source
    initial_hash = sha(source)
    doc = ezdxf.readfile(source)
    options = {"include": ["CUT_THROUGH"]} if tt else {}
    plate = cq.importers.importDXF(str(source), **options).wires().toPending().extrude(4)
    if tt:
        pockets = cq.importers.importDXF(str(source), include=["POCKET_1MM"]).wires().toPending().extrude(1)
        plate = plate.cut(pockets)
        for entity in doc.modelspace().query("CIRCLE"):
            if entity.dxf.layer == "COUNTERSINK_TOP_1P5MM":
                c = entity.dxf.center
                plate = plate.cut(cq.Solid.makeCone(1.65, 3.1, 1.5, cq.Vector(c.x, c.y, 2.5), cq.Vector(0, 0, 1)))
    before = plate.val()
    bbox = before.BoundingBox()
    added_holes = []
    slots = []
    if tt:
        # The pair at X +/-22, Z -37.536 belongs to the preserved original.
        # One centre hole permits one-/three-module layouts without shifting it.
        added_holes.append((0, -37.536, 3.3, "M3 terrain centre line module"))
        for sign in (-1, 1):
            for z in (-28, -35):
                added_holes.append((sign * (11 + side_shift), z, 2.3, "M2 fixed TT optical reader carrier"))
            slots.append({"x": sign * (16.8 + side_shift), "z": -14.10570562,
                          "width": 2.2, "depth": 8, "purpose": "22 x 1 mm authored inner-shaft encoder disk"})
    else:
        for x in (-16, 0, 16):
            added_holes.append((x, -25.25 if x == 0 else -29, 3.3, "M3 terrain line module"))
        for sign in (-1, 1):
            for z in (-28, -36):
                added_holes.append((sign * 40.5, z, 2.3, "M2 N20 wheel-aperture reader carrier"))
    layer = "CUT_THROUGH" if tt else "0"
    for x, z, diameter, purpose in added_holes:
        plate = plate.cut(cq.Workplane("XY").center(x, -z).circle(diameter / 2).extrude(4))
        doc.modelspace().add_circle((x, -z), diameter / 2, dxfattribs={"layer": layer})
    for slot in slots:
        x, z, w, d = [slot[k] for k in ("x", "z", "width", "depth")]
        plate = plate.cut(cq.Workplane("XY").center(x, -z).rect(w, d).extrude(4))
        doc.modelspace().add_lwpolyline([(x-w/2, -z-d/2), (x+w/2, -z-d/2),
                                      (x+w/2, -z+d/2), (x-w/2, -z+d/2)], close=True,
                                     dxfattribs={"layer": layer})
    solid = plate.val()
    assert solid.isValid() and len(solid.Solids()) == 1
    after_box = solid.BoundingBox()
    for dim in ("xmin", "xmax", "ymin", "ymax", "zmin", "zmax"):
        assert abs(getattr(bbox, dim) - getattr(after_box, dim)) < 1e-6, (key, dim)
    # Every change is a subtraction. The original outer profile is untouched.
    assert before.Volume() > solid.Volume() > before.Volume() * .99
    assert sha(source) == initial_hash
    part, render_topology = mesh_part(plate, output_name)
    filenames = []
    stl_topology = None
    for ext in ("stl", "dxf", "svg"):
        path = OUT / f"{output_name}.{ext}"
        if ext == "stl":
            stl_topology = write_closed_stl(part, path)
        elif ext == "dxf":
            doc.saveas(path)
        else:
            write_svg(doc, path, (bbox.xmin, bbox.ymin, bbox.xmax, bbox.ymax))
        payload = path.read_bytes()
        filenames.append({"filename": path.name, "name": path.name,
                          "label": {"stl": "Пластина v21 · STL", "dxf": "Контуры v21 · DXF", "svg": "Контуры v21 1:1 · SVG"}[ext],
                          "description": "Только местные крепления и прорези. Геометрия проверена в CAD; физическая сборка не проверена.",
                          "mime": {"stl": "model/stl", "dxf": "image/vnd.dxf", "svg": "image/svg+xml"}[ext],
                          "units": "mm", "sha256": sha(path), "bytes": len(payload),
                          "gzipBase64": base64.b64encode(gzip.compress(payload, mtime=0)).decode(),
                          "encoding": "gzip-base64"})
    MODELS[key] = {"name": output_name, "parts": [part], "fabrication": True,
                   "geometryLevel": "authored-fabrication", "revision": 21, "physicalTest": False,
                   "mountingHoles": [{"center": [x/1000, 0, z/1000], "diameter": d/1000,
                                       "axis": "Y", "through": True, "purpose": purpose}
                                      for x, z, d, purpose in added_holes]}
    FILES[key] = filenames
    REPORT["plates"][key] = {"source": str(source.relative_to(REPO)), "sourceSha256": initial_hash,
                             "originalVolumeMm3": before.Volume(), "volumeMm3": solid.Volume(),
                             "newHoles": [{"x": x, "z": z, "diameter": d, "purpose": purpose} for x, z, d, purpose in added_holes],
                             "newSlots": slots, "outerBoundsUnchanged": True, "validSolid": True,
                             "solidCount": len(solid.Solids()), "triangles": len(part["indices"]) // 3,
                             "renderTopology": render_topology, "stlTopology": stl_topology,
                             "files": [{k: v for k, v in f.items() if k != "gzipBase64"} for f in filenames]}


add_plate("tt-narrow", "assets/user-chassis/user-platform-200x138x4-v8.dxf", "user-platform-200x138x4-v21", tt=True)
add_plate("tt-wide", "assets/user-chassis/user-platform-200x148x4-v8.dxf", "user-platform-200x148x4-v21", tt=True, side_shift=5)
add_plate("round", "assets/round-v9/round-160-plate-v9.dxf", "round-160-plate-v21")
(OUT / "generated.js").write_text("// Generated by assets/wheel-v21/generate.py. Scene metres, Y up; fabrication millimetres.\n"
                                + "export const WHEEL_PLATE_MODELS_V21=" + json.dumps(MODELS, separators=(",", ":")) + ";\n"
                                + "export const WHEEL_PLATE_FILES_V21=" + json.dumps(FILES, separators=(",", ":")) + ";\n")
REPORT["generatorSha256"] = sha(Path(__file__))
(OUT / "validation.json").write_text(json.dumps(REPORT, indent=2) + "\n")
print(json.dumps({"plates": list(MODELS), "validSolids": all(p["validSolid"] for p in REPORT["plates"].values()),
                  "generatedBytes": (OUT / "generated.js").stat().st_size}))
