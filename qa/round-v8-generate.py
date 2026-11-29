#!/usr/bin/env python3
"""Entry point for the archived, reproducible round-v8 CAD generator."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).resolve().parents[1] / 'assets/round-v8/generate.py'), run_name='__main__')
