"""
Multi-Tenant Private-AI Python SDK
Setup configuration
"""

from setuptools import setup, find_packages

with open("README.md", "r", encoding="utf-8") as fh:
    long_description = fh.read()

setup(
    name="privateai-sdk",
    version="2.0.0",
    author="Private-AI Platform Team",
    author_email="support@privateai.cloud",
    description="Python SDK for the Multi-Tenant Private-AI API Platform",
    long_description=long_description,
    long_description_content_type="text/markdown",
    url="https://github.com/privateai/privateai-sdk-python",
    packages=find_packages(),
    classifiers=[
        "Development Status :: 5 - Production/Stable",
        "Intended Audience :: Developers",
        "License :: OSI Approved :: MIT License",
        "Operating System :: OS Independent",
        "Programming Language :: Python :: 3",
        "Programming Language :: Python :: 3.8",
        "Programming Language :: Python :: 3.9",
        "Programming Language :: Python :: 3.10",
        "Programming Language :: Python :: 3.11",
        "Programming Language :: Python :: 3.12",
        "Topic :: Software Development :: Libraries :: Python Modules",
        "Topic :: Scientific/Engineering :: Artificial Intelligence",
        "Topic :: Security :: Cryptography",
    ],
    python_requires=">=3.8",
    install_requires=[
        "aiohttp>=3.8.0",
        "cryptography>=3.4.0",
        "dataclasses-json>=0.5.0;python_version<'3.7'",
    ],
    extras_require={
        "dev": [
            "pytest>=7.0.0",
            "pytest-asyncio>=0.21.0",
            "black>=22.0.0",
            "flake8>=5.0.0",
            "mypy>=0.991",
            "pre-commit>=2.20.0",
        ],
        "docs": [
            "sphinx>=5.0.0",
            "sphinx-rtd-theme>=1.0.0",
            "myst-parser>=0.18.0",
        ],
    },
    entry_points={
        "console_scripts": [
            "privateai=privateai_sdk.cli:main",
        ],
    },
    include_package_data=True,
    zip_safe=False,
    keywords="private-ai, zero-knowledge, encryption, api, sdk, machine-learning, privacy, security",
    project_urls={
        "Bug Reports": "https://github.com/privateai/privateai-sdk-python/issues",
        "Source": "https://github.com/privateai/privateai-sdk-python",
        "Documentation": "https://docs.privateai.cloud/python-sdk",
    },
)