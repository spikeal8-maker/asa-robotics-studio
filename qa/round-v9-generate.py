#!/usr/bin/env python3
"""Regenerate the active round-v9 CAD and the matching browser assets."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).resolve().parents[1] / 'assets/round-v9/generate.py'), run_name='__main__')
