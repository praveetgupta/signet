"""Signet Engine.

The Python core that performs all Apple-facing work for Signet:
device I/O (via pymobiledevice3), Apple ID authentication, developer-services
provisioning, code signing, and installation. The desktop shell drives this
engine over a JSON protocol.

This package is intentionally usable stand-alone as a CLI:

    python -m signet_engine doctor
    python -m signet_engine devices
"""

__version__ = "0.1.0"
