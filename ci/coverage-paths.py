#!/usr/bin/env python3
"""Rewrites the file paths of a Cobertura report so they are relative to the repository root.

Coverage tools write paths relative to the folder they ran in, or to a <source> entry that is
an absolute path on the build machine. A coverage service matches lines by the path written
in the report, so the paths have to be the ones the repository uses. Files that are not
tracked by Git (generated code) are dropped from the report.

    ci/coverage-paths.py REPORT.xml [BASE]

BASE is the folder the paths are relative to when the report has no usable <source> entry;
it defaults to the current folder. The report is rewritten in place.
"""
import os
import subprocess
import sys
import xml.etree.ElementTree as ET


def main() -> int:
    if len(sys.argv) not in (2, 3):
        print(__doc__, file=sys.stderr)
        return 2
    report = sys.argv[1]
    base = os.path.abspath(sys.argv[2] if len(sys.argv) == 3 else os.getcwd())
    root = subprocess.run(["git", "rev-parse", "--show-toplevel"], check=True, capture_output=True, text=True).stdout.strip()
    tracked = set(subprocess.run(["git", "-C", root, "ls-files"], check=True, capture_output=True, text=True).stdout.splitlines())

    tree = ET.parse(report)
    coverage = tree.getroot()
    sources = [source.text.strip() for source in coverage.iter("source") if source.text and os.path.isabs(source.text.strip())]
    bases = sources + [base]

    def relative(filename):
        candidates = [filename] if os.path.isabs(filename) else [os.path.join(folder, filename) for folder in bases]
        for candidate in candidates:
            path = os.path.relpath(os.path.normpath(candidate), root).replace(os.sep, "/")
            if path in tracked:
                return path
        return None

    kept = dropped = 0
    for classes in coverage.iter("classes"):
        for entry in list(classes):
            path = relative(entry.get("filename", ""))
            if path is None:
                classes.remove(entry)
                dropped += 1
            else:
                entry.set("filename", path)
                kept += 1

    for element in coverage.findall("sources"):
        coverage.remove(element)
    listed = ET.Element("sources")
    ET.SubElement(listed, "source").text = "."
    coverage.insert(0, listed)

    tree.write(report, encoding="utf-8", xml_declaration=True)
    print(f"{report}: {kept} entries kept, {dropped} dropped")
    return 0 if kept else 1


if __name__ == "__main__":
    sys.exit(main())
